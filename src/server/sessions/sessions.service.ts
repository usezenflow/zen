import {
  BadRequestException,
  ConflictException,
  HttpException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "../nest";
import { uuid as randomUUID } from "@/server/prisma/store";
import {
  allowedRanges,
  completionOpensAt,
  DURATION_STEP_MINUTES,
  floorDuration,
  roundDuration,
  isFlexible,
  type BatchPreviewItem,
  type BatchPreviewSessionsResponse,
  type Clock,
  type ContinueSessionResponse,
  type EditPreview,
  type RemoveSessionResponse,
  type Session as SharedSession,
  type SeriesPatchResponse,
  type SeriesText,
  type SessionDetailResponse,
  type SessionWindow,
  type SessionPreview,
  type SessionsListResponse,
  type Slot,
  type StewardDiff,
  type StewardUndo,
  type TaskKind,
  type CreateSessionResponse,
  type UpdateSessionResponse,
  URGENT_MS,
  isUrgent,
} from "@/shared";
import { minutesToUtc } from "../common/utils";
import { fitSize, stretchSit, type PrepSize } from "../prep/sizing";
import { spreadSteps } from "../prep/titles";
import {
  SCAN_CAP_DAYS,
  SIT_MAX,
  SIT_MIN,
  UNDATED_DUE_DAYS,
} from "../scheduler/constants";
import { expandRrule } from "../scheduler/recurrence";
import {
  completeEventData,
  deleteEventData,
  editEventData,
  moveEventData,
  recordSessionEvent,
} from "./session-events";
import {
  Prisma,
  SessionEventType,
  type Session,
  type User,
} from "../generated/prisma";
import { PrismaService } from "../prisma/prisma.service";
import {
  planEvent,
  SchedulerService,
  type PlanAdd,
  type PlanResult,
  type PlanSnapshot,
} from "../scheduler/scheduler.service";
import { addDaysStr, DAY_MS, localDateStr } from "../scheduler/time";
import { MAX_RANGE_DAYS, ListSessionsDto } from "./dto/list-sessions.dto";
import {
  bounds,
  createFixed,
  fixedStart,
  findSession,
  insertTask,
} from "./persist";
import { CreateSessionDto, UpdateSessionDto } from "./dto/session.dto";
import { SeriesPatchDto } from "./dto/series-patch.dto";
import { seriesChanges, templateOf } from "./series";
import { removePrep, repeatDays } from "./repeat";
import { toSessionDto } from "./session-mapper";
import { isSynced } from "./synced-lock";
import { assertDeadlineWithinCap, assertTaskBounds } from "./task-bounds";
import type { SessionRow } from "./types";

const MS_PER_MINUTE = 60_000;
const FIXED_SLIVER_MINUTES = 15;

/** Plain error text of a Nest HttpException, joining validation arrays with newlines. */
function httpErrorMessage(err: HttpException): string {
  const res = err.getResponse();
  if (typeof res === "string") return res;
  if (res && typeof res === "object" && "message" in res) {
    const msg = (res as { message?: unknown }).message;
    if (Array.isArray(msg)) return msg.map(String).join("\n");
    if (typeof msg === "string") return msg;
  }
  return err.message;
}

/** Fixed occurrence starts for preview/snapshot, matching `createFixed`. */
function fixedStarts(dto: CreateSessionDto, tz: string, now: Date): Date[] {
  const start = fixedStart(dto, tz);
  if (!dto.rrule) return [start];
  const from = now > start ? now : start;
  const starts = expandRrule(
    dto.rrule,
    start,
    from,
    new Date(from.getTime() + SCAN_CAP_DAYS * DAY_MS),
    tz,
  );
  if (starts.length === 0)
    throw new BadRequestException("rrule ends before the block starts");
  return starts;
}

/** In-memory row mirroring `insertTask` so follow-up snapshot plans see it as a normal piece. */
function virtualTaskRow(args: {
  id: string;
  item: CreateSessionDto;
  user: User;
  now: Date;
  end: Date;
  start: Date;
  durationMinutes: number;
  proposed: boolean;
  planGroupId: string | null;
  seriesId: string | null;
  detached: boolean;
}): Session {
  const { item, user, now, end, start } = args;
  return {
    id: args.id,
    userId: user.id,
    type: item.type === "ASSIGNMENT" ? "ASSIGNMENT" : "TASK",
    source: "USER",
    title: item.title,
    note: item.note ?? null,
    location: item.location ?? null,
    reminderMinutes: item.reminderMinutes ?? [],
    durationMinutes: args.durationMinutes,
    deadline: end,
    scheduledStartTime: start,
    proposedStartTime: args.proposed ? start : null,
    notBefore: item.notBefore ? new Date(item.notBefore) : null,
    windows: item.windows ?? [],
    clocks: item.clocks?.length
      ? (item.clocks as unknown as Prisma.JsonValue)
      : null,
    days: item.days ?? [],
    prepForSessionId: item.prepForSessionId ?? null,
    lmsCourseId: null,
    planGroupId: args.planGroupId,
    seriesId: args.seriesId,
    detached: args.detached,
    guessed: !!item.durationGuessed,
    completedAt: null,
    lastMovedAt: null,
    deleted: false,
    externalKey: null,
    scheduleStudyUnitId: null,
    createdAt: now,
    updatedAt: now,
  } as unknown as Session;
}

const startOf = (r: Pick<SessionRow, "scheduledStartTime">) =>
  (r.scheduledStartTime as Date).getTime();

/** The bounds a flexible session is checked against before it is planned. */
function assertFlexible(dto: CreateSessionDto, now: Date): void {
  assertDeadlineWithinCap(new Date(dto.deadline as string), now);
  // A guessed length never rejects: the placer cuts its sittings to the hours asked.
  // Work longer than its part of the day is split; only a sitting that fits no range is refused.
  if (!dto.durationGuessed)
    assertTaskBounds({
      ...dto,
      durationMinutes: Math.min(dto.durationMinutes, SIT_MIN),
    });
  const held = heldOf(dto).sort((a, b) => a.startMs - b.startMs);
  if (!held.length) return;
  if (dto.rrule || dto.scheduledStartTime)
    throw new BadRequestException("Sessions cannot repeat or have a start");
  if (held[0].startMs < now.getTime())
    throw new BadRequestException("Sessions cannot start in the past");
  if (held.some((h, i) => i > 0 && h.startMs < endOf(held[i - 1])))
    throw new BadRequestException("Sessions cannot overlap");
  if (minutesOf(held) > dto.durationMinutes)
    throw new BadRequestException("Sessions are longer than the task");
}

/** The sittings the student set in the preview, as slots. */
const heldOf = (dto: CreateSessionDto): Slot[] => slotsOfBody(dto.sittings);

const slotsOfBody = (list: CreateSessionDto["taken"]): Slot[] =>
  (list ?? []).map((s) => ({
    startMs: Date.parse(s.start),
    durationMinutes: s.durationMinutes,
  }));

/** The longest sitting the hours asked allow, on the sitting grid; undefined when any time does. */
function longestRange(item: CreateSessionDto): number | undefined {
  const ranges = allowedRanges(item.windows ?? [], item.clocks ?? []);
  if (!ranges.length) return undefined;
  const longest = Math.max(...ranges.map(([lo, hi]) => hi - lo));
  return Math.max(SIT_MIN, Math.floor(longest / SIT_MIN) * SIT_MIN);
}

const endOf = (s: Slot) => s.startMs + s.durationMinutes * MS_PER_MINUTE;
const minutesOf = (slots: Slot[]) =>
  slots.reduce((n, s) => n + s.durationMinutes, 0);
/** Equal by value: dates by time, arrays and objects by their JSON. */
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const sameSlot = (a: Slot, b: Slot) =>
  a.startMs === b.startMs && a.durationMinutes === b.durationMinutes;
/** A stated length the placer could not fill in full: the work would be dropped, so no room. A guessed one may be cut. */
const shortOf = (p: { item: CreateSessionDto; slots: Slot[] }) =>
  !p.item.durationGuessed && minutesOf(p.slots) < p.item.durationMinutes;

/** Completion closes 23:59 on the day after the session ends, in the user's timezone. */
function assertNotClosed(row: SessionRow, tz: string, now: Date): void {
  const start = row.scheduledStartTime as Date;
  const end = new Date(start.getTime() + row.durationMinutes * MS_PER_MINUTE);
  const closes = minutesToUtc(addDaysStr(localDateStr(end, tz), 1), 1439, tz);
  if (now > closes) throw new BadRequestException("Finishing has closed");
}

/** Continue opens once the session starts; teaching keeps its own 30% rule. */
function assertContinueWindow(row: SessionRow, tz: string, now: Date): void {
  if (now.getTime() < startOf(row))
    throw new BadRequestException("Not started yet");
  assertNotClosed(row, tz, now);
}

/** A flexible item sized like exam prep for the time from the later of now and its earliest start to its deadline. Null when none is left. */
function deadlineFit(item: CreateSessionDto, now: Date): PrepSize | null {
  const from = Math.max(
    now.getTime(),
    item.notBefore ? Date.parse(item.notBefore) : 0,
  );
  const due = Date.parse(item.deadline as string);
  const left = (due - from) / MS_PER_MINUTE;
  if (left <= 0) return null;
  const fit = fitSize(
    {
      workMinutes: item.durationMinutes,
      // zen: the reader's guess of a sitting grows from its own size
      maxSit: (item.durationGuessed && item.sittingMinutes) || SIT_MAX,
      startDays: 0,
    },
    left,
  );
  // fitSize counts whole days; under a day the work also fits the time left from its first start: now when urgent, else the next half hour.
  const cell = SIT_MIN * MS_PER_MINUTE;
  const first =
    due - now.getTime() < URGENT_MS ? from : Math.ceil(from / cell) * cell;
  const room = Math.floor((due - first) / MS_PER_MINUTE);
  return {
    ...fit,
    workMinutes: Math.min(fit.workMinutes, floorDuration(room)),
  };
}

/** Local days from the later of now and its earliest start to its deadline, a part day counting as a day; a deadline at midnight owns no time that day. */
function spanDays(item: CreateSessionDto, now: Date, tz: string): number {
  const from = Math.max(
    now.getTime(),
    item.notBefore ? Date.parse(item.notBefore) : 0,
  );
  const due = Date.parse(item.deadline as string) - 1;
  const day = (ms: number) => Date.parse(localDateStr(new Date(ms), tz));
  return Math.max(1, (day(due) - day(from)) / DAY_MS + 1);
}

/** An undated flexible item is due `UNDATED_DUE_DAYS` from now. */
const withDeadline = (dto: CreateSessionDto, now: Date): CreateSessionDto =>
  isFlexible(dto) && !dto.deadline
    ? {
        ...dto,
        deadline: new Date(
          now.getTime() + UNDATED_DUE_DAYS * DAY_MS,
        ).toISOString(),
      }
    : dto;

/**
 * The piece a flexible item adds to a plan. A guessed length gives way to the
 * deadline: sized to the time left, and the placer may cut it to one sitting.
 * A stated length keeps its work and stretches its sittings when the days are short.
 */
function addOf(
  item: CreateSessionDto,
  kind: TaskKind,
  now: Date,
  tz: string,
): { add: PlanAdd; held: Slot[] } {
  const held = heldOf(item);
  // Held sittings are done planning; only the rest of the work is sized.
  const rest = {
    ...item,
    durationMinutes: item.durationMinutes - minutesOf(held),
  };
  const fit =
    rest.durationMinutes > 0 &&
    (item.type === "ASSIGNMENT" || item.durationGuessed)
      ? deadlineFit(rest, now)
      : null;
  const work =
    fit && item.durationGuessed ? fit.workMinutes : rest.durationMinutes;
  // A stated sitting length is every sitting's, so the count holds; the hours asked still cap it.
  // zen: a guessed one gives way when the days are short, as exam prep does: fewer, longer sittings.
  const sitting =
    item.durationGuessed && fit && fit.maxSit !== item.sittingMinutes
      ? undefined
      : item.sittingMinutes;
  const cap = longestRange(item) ?? Infinity;
  const sit = Math.min(cap, sitting ?? fit?.maxSit ?? SIT_MAX);
  const stated = item.type !== "ASSIGNMENT" && !item.durationGuessed;
  const maxSit = stated
    ? Math.min(cap, stretchSit(work, sit, spanDays(item, now, tz)))
    : sit;
  const minSit = sitting ? maxSit : SIT_MIN;
  return {
    held,
    add: {
      id: randomUUID(),
      kind,
      durationMinutes: minutesOf(held) + work,
      ...(fit &&
        item.durationGuessed && {
          minWorkMinutes: minutesOf(held) + Math.min(minSit, work),
        }),
      held,
      deadline: new Date(item.deadline as string),
      notBefore: item.notBefore ? new Date(item.notBefore) : null,
      ...(sitting && { minSit }),
      maxSit,
      windows: item.windows,
      clocks: item.clocks,
      days: item.days,
    },
  };
}

/** The placement flags of a plan change, with a key only when true. */
function flagsOf(change?: { outside?: boolean; early?: boolean }) {
  return {
    ...(change?.outside && { outside: true }),
    ...(change?.early && { early: true }),
  };
}

/** A repeat drops today, never a later first day, when today's hours have no room left. */
const skipTodayRepeat = (args: {
  total: number;
  item: CreateSessionDto;
  todayStartIso: string;
  change?: { outside?: boolean; reason?: string };
}): boolean =>
  args.total > 1 &&
  args.item.notBefore === args.todayStartIso &&
  Boolean(args.item.windows?.length || args.item.clocks?.length) &&
  Boolean(args.change?.outside || args.change?.reason === "late");

/** Rows of other pieces the plan moves, from their saved start to the new one, mapped to slots in order as `commit` does. */
function movedBy(res: PlanResult, rowId: string): EditPreview["moved"] {
  const own = res.pieceOf.get(rowId);
  return res.changes.flatMap((c) =>
    c.id === own
      ? []
      : (res.rows.get(c.id) ?? []).flatMap((r, i) => {
          const slot = c.to[i];
          return slot && slot.startMs !== startOf(r)
            ? [
                {
                  id: r.id,
                  title: r.title,
                  type: r.type,
                  from: (r.scheduledStartTime as Date).toISOString(),
                  to: new Date(slot.startMs).toISOString(),
                },
              ]
            : [];
        }),
  );
}

/** Sessions: create, list, get, update, remove, complete, continue, later, series and undo. Placement is the scheduler's. */
/** Fields whose edit makes a synced row the student's. Reminders stay out. */
const ownsSynced = (dto: UpdateSessionDto) =>
  [
    dto.title,
    dto.note,
    dto.location,
    dto.durationMinutes,
    dto.deadline,
    dto.scheduledStartTime,
  ].some((v) => v !== undefined);

export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly scheduler: SchedulerService,
  ) {}

  /** A new fixed block sends a task in progress later, as the Later tap does. A failure leaves the block saved. */
  private async deferRunning(user: User, now: Date) {
    const rows = await this.prisma.session.findMany({
      where: {
        userId: user.id,
        deleted: false,
        type: "TASK",
        completedAt: null,
        deadline: { not: null },
        scheduledStartTime: {
          gte: new Date(now.getTime() - 2 * DAY_MS),
          lte: now,
        },
      },
    });
    const ids = rows
      .filter(
        (r) =>
          (r.scheduledStartTime as Date).getTime() +
            r.durationMinutes * MS_PER_MINUTE >
          now.getTime(),
      )
      .map((r) => r.id);
    if (!ids.length) return;
    await this.scheduler.rescheduleAll(user, ids, now).catch((err: Error) => {
      this.logger.warn(`defer after fixed block failed: ${err.message}`);
    });
  }

  /** Runs `fn` as one transaction: a failed plan or save leaves the schedule as it was. */
  private locked<T>(user: Pick<User, "id">, fn: () => Promise<T>): Promise<T> {
    // the local router runs one request at a time; the transaction rolls a failed one back
    return this.prisma.$transaction(() => fn());
  }

  /** A flexible session is planned before it is written; when the placer is down the request fails. */
  async create(
    input: CreateSessionDto,
    user: User,
    now = new Date(),
  ): Promise<CreateSessionResponse> {
    // zen: a create that joins another session's repeat, prep or plan
    if (!input.joins) return this.createRows(input, user, now);
    return this.locked(user, async () => {
      const sibling = await findSession(this.prisma, { id: input.joins }, user, input.joins as string);
      const made = await this.createRows(input, user, now);
      await this.join(made.createdIds ?? [made.id], sibling);
      return made;
    });
  }

  /** zen: puts new rows in the repeat, prep or plan of `sibling`, held where they are; a one-off becomes a plan of its own id. */
  private async join(ids: string[], sibling: SessionRow): Promise<void> {
    const { seriesId, prepForSessionId } = sibling;
    // A synced row stays out of a plan: the sync reads one as its own sittings.
    const planGroupId = seriesId ? null : (sibling.planGroupId ?? (sibling.source === "USER" ? sibling.id : null));
    await this.prisma.session.updateMany({
      where: { id: { in: ids }, userId: sibling.userId },
      data: { seriesId, prepForSessionId, planGroupId, detached: true },
    });
    if (planGroupId && !sibling.planGroupId)
      await this.prisma.session.update({ where: { id: sibling.id }, data: { planGroupId } });
  }

  private createRows(
    input: CreateSessionDto,
    user: User,
    now: Date,
  ): Promise<CreateSessionResponse> {
    return this.locked(user, async () => {
      const dto = withDeadline(input, now);
      if (!isFlexible(dto)) {
        const blocks = await createFixed(this.prisma, dto, user, now);
        // zen: linked in the exam's own write, so the app never plans a second prep beside this one
        if (dto.type === "EXAM" && dto.prepIds?.length)
          await this.prisma.session.updateMany({
            where: { id: { in: dto.prepIds }, userId: user.id, type: "TASK", deleted: false, prepForSessionId: null },
            data: { prepForSessionId: blocks[0].id },
          });
        await this.deferRunning(user, now);
        return {
          ...toSessionDto(blocks[0]),
          ...(blocks.length > 1 && { createdIds: blocks.map((b) => b.id) }),
        };
      }
      assertFlexible(dto, now);
      const { res, placed, seriesId } = await this.placeAll(dto, user, now, []);
      const pending: {
        item: CreateSessionDto;
        start: Date;
        id: string;
        proposed: boolean;
        planGroupId: string | null;
        detached: boolean;
      }[] = [];
      let flags = {};
      for (const { item, id, held, slots, change } of placed) {
        if (!slots.length || shortOf({ item, slots }))
          throw new ConflictException("No free time before the deadline");
        flags = { ...flags, ...flagsOf(change) };
        const titles =
          dto.steps &&
          (slots.length === 1
            ? dto.steps
            : spreadSteps(dto.steps, slots.length));
        for (const [i, slot] of slots.entries()) {
          // A held or typed sitting is placed by hand, so later plans keep it; a placed one is a proposal.
          const kept = held.some((h) => sameSlot(h, slot));
          pending.push({
            item: {
              ...item,
              durationMinutes: slot.durationMinutes,
              ...(titles && { title: titles[i] }),
            },
            start: new Date(slot.startMs),
            id: i === 0 ? id : randomUUID(),
            proposed: !kept,
            planGroupId: slots.length > 1 ? id : null,
            detached: kept && !item.scheduledStartTime,
          });
        }
      }
      let systemMoves = 0;
      const rows = await this.prisma.$transaction(async (tx) => {
        if (res) {
          const { writes, events } = this.scheduler.writesOf(user.id, res, tx);
          for (const write of writes) await write;
          systemMoves = events;
        }
        const created: SessionRow[] = [];
        for (const p of pending) {
          created.push(
            await insertTask(
              tx,
              p.item,
              user,
              new Date(p.item.deadline as string),
              p.start,
              p.id,
              p.proposed,
              p.planGroupId,
              seriesId,
              p.detached,
            ),
          );
        }
        return created;
      });
      if (systemMoves)
        recordSessionEvent(SessionEventType.SYSTEM_MOVE, systemMoves);
      return {
        ...toSessionDto(rows[0]),
        ...flags,
        ...(rows.length > 1 && { createdIds: rows.map((r) => r.id) }),
      };
    });
  }

  /** Where `create` would place the session, with the same checks. Saves nothing; no room is an empty list. */
  preview(
    dto: CreateSessionDto,
    user: User,
    now = new Date(),
  ): Promise<SessionPreview> {
    return this.locked(user, () => this.draftCreate(dto, user, now));
  }

  /** Previews a batch of creates in order on one shared snapshot so preview matches sequential creates. A placer outage fails the batch. */
  previewBatch(
    dtos: CreateSessionDto[],
    user: User,
    now = new Date(),
  ): Promise<BatchPreviewSessionsResponse> {
    return this.locked(user, async () => {
      const snapshot = await this.scheduler.loadSnapshot(user, now);
      const items: BatchPreviewItem[] = [];
      for (const dto of dtos) {
        try {
          items.push(await this.draftCreate(dto, user, now, snapshot));
        } catch (err) {
          if (
            err instanceof HttpException &&
            !(err instanceof ServiceUnavailableException)
          ) {
            items.push({ slots: [], error: httpErrorMessage(err) });
            continue;
          }
          throw err;
        }
      }
      return { items };
    });
  }

  /** The slots `create` would save for `input`, unsaved. With a snapshot, the slots join it for the next item. */
  private async draftCreate(
    input: CreateSessionDto,
    user: User,
    now: Date,
    snapshot?: PlanSnapshot,
  ): Promise<SessionPreview> {
    const dto = withDeadline(input, now);
    if (!isFlexible(dto)) {
      const starts = fixedStarts(dto, user.timezone, now);
      if (snapshot && dto.durationMinutes > FIXED_SLIVER_MINUTES) {
        this.scheduler.applyToSnapshot(
          snapshot,
          null,
          [],
          starts.map((s) => ({
            start: s.getTime(),
            end:
              s.getTime() +
              dto.durationMinutes * MS_PER_MINUTE,
          })),
        );
      }
      return {
        slots: starts.map((s) => ({
          start: s.toISOString(),
          durationMinutes: dto.durationMinutes,
        })),
      };
    }
    assertFlexible(dto, now);
    const { res, placed, seriesId } = await this.placeAll(
      dto,
      user,
      now,
      slotsOfBody(dto.taken),
      snapshot,
    );
    // No room for the whole task: say so, as create refuses it.
    if (placed.some((p) => shortOf(p))) return { slots: [] };
    const slots: SessionPreview["slots"] = [];
    const added: Session[] = [];
    let flags = {};
    for (const { item, id, held, slots: planned, change } of placed) {
      flags = { ...flags, ...flagsOf(change) };
      for (const [i, slot] of planned.entries()) {
        const start = new Date(slot.startMs);
        slots.push({
          start: start.toISOString(),
          durationMinutes: slot.durationMinutes,
        });
        const kept = held.some((h) => sameSlot(h, slot));
        if (snapshot)
          added.push(
            virtualTaskRow({
              id: i === 0 ? id : randomUUID(),
              item,
              user,
              now,
              end: new Date(item.deadline as string),
              start,
              durationMinutes: slot.durationMinutes,
              proposed: !kept,
              planGroupId: planned.length > 1 ? id : null,
              seriesId,
              detached: kept && !item.scheduledStartTime,
            }),
          );
      }
    }
    if (snapshot) this.scheduler.applyToSnapshot(snapshot, res, added);
    return {
      slots: slots.sort((a, b) => a.start.localeCompare(b.start)),
      ...flags,
    };
  }

  /**
   * Places every occurrence of a flexible create in one plan, unsaved. An
   * occurrence with a typed start keeps it and blocks its time. A repeat drops
   * today, never a later first day, when today's hours have no room left.
   */
  private async placeAll(
    dto: CreateSessionDto,
    user: User,
    now: Date,
    taken: Slot[],
    snapshot?: PlanSnapshot,
  ) {
    const occurrences = repeatDays(dto, now, user.timezone);
    const seriesId = occurrences.length > 1 ? randomUUID() : null;
    const todayStartIso = minutesToUtc(
      localDateStr(now, user.timezone),
      0,
      user.timezone,
    ).toISOString();
    const kind = await this.scheduler.kindOf(user.id, dto);
    const drafts = occurrences.map((item) =>
      item.scheduledStartTime
        ? {
            item,
            add: null,
            held: [
              {
                startMs: Date.parse(item.scheduledStartTime),
                durationMinutes: item.durationMinutes,
              },
            ],
          }
        : { item, ...addOf(item, kind, now, user.timezone) },
    );
    const planOf = (list: typeof drafts) => {
      const adds = list.flatMap((d) => (d.add ? [d.add] : []));
      return adds.length
        ? this.scheduler.plan(user, now, {
            adds,
            taken: [...taken, ...list.flatMap((d) => (d.add ? [] : d.held))],
            ...(snapshot && { snapshot }),
          })
        : Promise.resolve(null);
    };
    let res = await planOf(drafts);
    const today = drafts[0].add;
    // Dropped today plans again without it, so its late or outside sitting takes no later day's hours and none of its moves save.
    if (
      today &&
      skipTodayRepeat({
        total: occurrences.length,
        item: drafts[0].item,
        todayStartIso,
        change: res?.changes.find((c) => c.id === today.id),
      })
    ) {
      drafts.shift();
      res = await planOf(drafts);
    }
    const placed = drafts.map(({ item, add, held }) => {
      const id = add?.id ?? randomUUID();
      // The placer reports no change when the held sittings already cover the work.
      const got = add && res ? this.scheduler.slotsOf(res, id) : [];
      return {
        item,
        id,
        held,
        change: res?.changes.find((c) => c.id === id),
        slots: got.length ? got : held,
      };
    });
    return { res, placed, seriesId };
  }

  async list(dto: ListSessionsDto, user: User): Promise<SessionsListResponse> {
    const tz = user.timezone;
    const days = (Date.parse(dto.to) - Date.parse(dto.from)) / DAY_MS + 1;
    if (!(days >= 1 && days <= MAX_RANGE_DAYS))
      throw new BadRequestException(
        `Range must be 1 to ${MAX_RANGE_DAYS} days`,
      );
    const from = minutesToUtc(dto.from, 0, tz);
    const to = minutesToUtc(dto.to, 1439, tz);
    const rows = await this.prisma.session.findMany({
      where: {
        userId: user.id,
        deleted: false,
        ...(dto.types?.length && { type: { in: dto.types } }),
        scheduledStartTime: { gte: new Date(from.getTime() - DAY_MS), lte: to },
      },
    });
    const inRange = rows.filter(
      (row) =>
        row.scheduledStartTime!.getTime() +
          row.durationMinutes * MS_PER_MINUTE >
        from.getTime(),
    );
    const units = [
      ...new Set(
        inRange
          .filter((r) => r.type === "EXAM" && r.scheduleStudyUnitId)
          .map((r) => r.scheduleStudyUnitId!),
      ),
    ];
    const sections = units.length
      ? await this.prisma.portalSection.findMany({
          where: { scheduleStudyUnitId: { in: units } },
        })
      : [];
    const sectionOf = new Map(sections.map((s) => [s.scheduleStudyUnitId, s]));
    const sessions = inRange
      .map((row) => {
        const dto = toSessionDto(row);
        const section =
          row.type === "EXAM" && row.scheduleStudyUnitId
            ? sectionOf.get(row.scheduleStudyUnitId)
            : undefined;
        return section
          ? { ...dto, examFormat: section.examFormat, credits: section.credits }
          : dto;
      })
      // ISO strings in UTC order as plain strings; localeCompare is slow on Hermes.
      .sort((a, b) => {
        const x = a.scheduledStartTime ?? "", y = b.scheduledStartTime ?? "";
        return x < y ? -1 : x > y ? 1 : 0;
      });
    return { sessions };
  }

  async get(id: string, user: User): Promise<SessionDetailResponse> {
    const row = await findSession(this.prisma, { id }, user, id);
    const [preps, target, course, series] = await Promise.all([
      this.prisma.session.findMany({
        where: { userId: user.id, deleted: false, prepForSessionId: row.id },
        orderBy: { createdAt: "asc" },
      }),
      row.prepForSessionId
        ? this.prisma.session.findFirst({
            where: {
              id: row.prepForSessionId,
              userId: user.id,
              deleted: false,
            },
          })
        : null,
      row.lmsCourseId
        ? this.prisma.lmsCourse.findUnique({
            where: { lmsCourseId: row.lmsCourseId },
            select: { fullName: true },
          })
        : null,
      // zen: the sheet edits the whole rule, past the days the calendar has loaded.
      row.seriesId
        ? this.prisma.session.findMany({
            where: { userId: user.id, deleted: false, seriesId: row.seriesId },
          })
        : [],
    ]);
    return {
      ...toSessionDto(row),
      seriesSessions: series.map(toSessionDto),
      prepSessions: preps.map(toSessionDto),
      prepTarget: target ? toSessionDto(target) : null,
      courseName: course?.fullName ?? null,
    };
  }

  /** A change of start teaches the placer; of deadline, length or bounds, it re-plans the task. The plan's moves save with the row. */
  update(
    id: string,
    dto: UpdateSessionDto,
    user: User,
    now = new Date(),
  ): Promise<UpdateSessionResponse> {
    return this.locked(user, () => this.saveEdit(id, dto, user, now));
  }

  private async saveEdit(
    id: string,
    dto: UpdateSessionDto,
    user: User,
    now: Date,
  ): Promise<UpdateSessionResponse> {
    const { row, next, res, moved, replace, retimed } = await this.draftEdit(
      id,
      dto,
      user,
      now,
    );
    const oldStart = row.scheduledStartTime;
    const start = next.scheduledStartTime;
    // What the student asked, not what the plan cut the sitting to.
    const durationChanged =
      (dto.durationMinutes ?? row.durationMinutes) !== row.durationMinutes;
    const startMoved =
      !!dto.scheduledStartTime &&
      !!oldStart &&
      oldStart.getTime() !== start?.getTime();
    const remindersChanged =
      next.reminderMinutes.join() !== row.reminderMinutes.join();
    let systemMoves = 0;
    const updated = await this.prisma.$transaction(async (tx) => {
      if (res) {
        const { writes, events } = this.scheduler.writesOf(user.id, res, tx);
        for (const write of writes) await write;
        systemMoves = events;
      }
      const saved = await tx.session.update({
        where: { id: row.id },
        data: {
          ...(dto.title !== undefined && { title: dto.title }),
          ...(dto.note !== undefined && { note: dto.note }),
          ...(dto.location !== undefined && { location: dto.location }),
          ...(dto.reminderMinutes && { reminderMinutes: dto.reminderMinutes }),
          durationMinutes: next.durationMinutes,
          deadline: next.deadline,
          scheduledStartTime: start,
          // The student owns an edited synced row: the sync skips rows with lastMovedAt.
          ...((moved || (isSynced(row) && ownsSynced(dto))) && {
            lastMovedAt: now,
          }),
          ...(replace && { proposedStartTime: start }),
          ...(dto.scheduledStartTime && { proposedStartTime: null }),
          ...(retimed && { detached: true }),
          ...(dto.durationMinutes && { guessed: false }),
          ...bounds(dto),
        },
      });
      // zen: a deadline is the task's, so its other sittings take it too.
      if (dto.deadline && row.source === "USER" && !row.seriesId)
        await tx.session.updateMany({
          where: {
            userId: user.id,
            planGroupId: row.planGroupId ?? row.id,
            deleted: false,
            completedAt: null,
          },
          data: { deadline: next.deadline },
        });
      // zen: open tasks due when this event starts stay due when it starts.
      if (startMoved && oldStart && start)
        await tx.session.updateMany({
          where: {
            userId: user.id,
            prepForSessionId: row.id,
            deadline: oldStart,
            deleted: false,
            completedAt: null,
          },
          data: { deadline: start },
        });
      if (startMoved && oldStart)
        await tx.sessionEvent.create({
          data: moveEventData({
            sessionId: row.id,
            userId: user.id,
            oldStart,
            oldDurationMinutes: row.durationMinutes,
            newStart: start as Date,
            newDurationMinutes: next.durationMinutes,
          }),
        });
      if (durationChanged || remindersChanged)
        await tx.sessionEvent.create({
          data: editEventData({
            sessionId: row.id,
            userId: user.id,
            old: {
              durationMinutes: row.durationMinutes,
              reminderMinutes: row.reminderMinutes,
            },
            next: {
              durationMinutes: next.durationMinutes,
              reminderMinutes: saved.reminderMinutes,
            },
          }),
        });
      return saved;
    });
    if (systemMoves)
      recordSessionEvent(SessionEventType.SYSTEM_MOVE, systemMoves);
    if (startMoved && oldStart) recordSessionEvent(SessionEventType.MOVE);
    if (durationChanged || remindersChanged)
      recordSessionEvent(SessionEventType.EDIT);
    if (moved && oldStart && (start as Date).getTime() > now.getTime())
      await this.scheduler.learn(updated, user, oldStart, start as Date);
    // Undo of a plan that logged no move is a 404, so the client gets no plan id for it.
    return {
      ...toSessionDto(updated),
      planId: res && systemMoves ? res.planId : null,
      ...flagsOf(res?.changes.find((c) => c.id === res.pieceOf.get(row.id))),
    };
  }

  /** What `update` with the same body would save: the session, the rows the plan moves for it, and whether it ends late. Saves nothing. */
  async previewEdit(
    id: string,
    dto: UpdateSessionDto,
    user: User,
    now = new Date(),
  ): Promise<EditPreview> {
    const { row, next, res } = await this.draftEdit(id, dto, user, now);
    const session = toSessionDto(next);
    const change = res?.changes.find((c) => c.id === res.pieceOf.get(row.id));
    return {
      session,
      moved: res ? movedBy(res, row.id) : [],
      late: session.late,
      ...flagsOf(change),
    };
  }

  /**
   * An edit's new row and the plan that makes room for it, unsaved. A new
   * deadline, bounds or earliest start re-plan the task. A start set by hand, or a
   * new length that still fits at the current start, is held and the flexible
   * tasks in its way are planned around it.
   */
  private async draftEdit(
    id: string,
    dto: UpdateSessionDto,
    user: User,
    now: Date,
  ) {
    const row = await findSession(this.prisma, { id }, user, id);
    const flexible = row.deadline !== null;
    if (dto.deadline === null && !row.scheduledStartTime)
      throw new BadRequestException("An unplaced task needs a deadline");
    const deadline =
      dto.deadline === undefined
        ? row.deadline
        : dto.deadline
          ? new Date(dto.deadline)
          : null;
    if (dto.deadline) assertDeadlineWithinCap(deadline as Date, now);
    const durationMinutes = dto.durationMinutes ?? row.durationMinutes;
    const windows = dto.windows ?? (row.windows as SessionWindow[]);
    const clocks =
      dto.clocks !== undefined ? dto.clocks : (row.clocks as Clock[] | null);
    if (flexible) assertTaskBounds({ windows, clocks, durationMinutes });

    const oldStart = row.scheduledStartTime;
    let start = dto.scheduledStartTime
      ? new Date(dto.scheduledStartTime)
      : oldStart;
    if (dto.scheduledStartTime && !flexible) start!.setUTCSeconds(0, 0);
    const moved =
      flexible &&
      !!dto.scheduledStartTime &&
      oldStart?.getTime() !== start?.getTime();
    const notBefore =
      dto.notBefore !== undefined
        ? dto.notBefore
          ? new Date(dto.notBefore)
          : null
        : row.notBefore;
    const days = dto.days ?? row.days;
    const durationChanged = durationMinutes !== row.durationMinutes;
    // A new length alone keeps the start and moves the end, when the longer row still fits there.
    const resizedInPlace =
      flexible &&
      durationChanged &&
      !dto.scheduledStartTime &&
      !!start &&
      same(deadline, row.deadline) &&
      same(notBefore, row.notBefore) &&
      same(windows, row.windows) &&
      same(clocks ?? [], row.clocks ?? []) &&
      same(days, row.days) &&
      (await this.fitsAt(user, start, durationMinutes, deadline));
    const replace =
      flexible &&
      !dto.scheduledStartTime &&
      !resizedInPlace &&
      !!(
        dto.deadline ||
        dto.durationMinutes ||
        "notBefore" in dto ||
        dto.windows ||
        "clocks" in dto ||
        dto.days
      );
    const startChanged =
      !!dto.scheduledStartTime &&
      new Date(dto.scheduledStartTime).getTime() !== oldStart?.getTime();
    if (row.completedAt && (replace || startChanged || durationChanged))
      throw new BadRequestException(
        "A finished session can't be moved or resized",
      );
    let res: PlanResult | null = null;
    let length = durationMinutes;
    if (replace && deadline) {
      res = await this.scheduler.plan(user, now, {
        edit: {
          id: row.id,
          ...((!same(days, row.days) ||
            !same(windows, row.windows) ||
            !same(clocks ?? [], row.clocks ?? []) ||
            !same(notBefore, row.notBefore)) && { move: true }),
          durationMinutes,
          deadline,
          notBefore,
          windows,
          clocks,
          days,
        },
      });
      start = this.scheduler.startOf(res, row.id) ?? start;
      // zen: the plan may give this sitting another length; writing the old one back would change the task's total.
      const slot = this.scheduler
        .slotsOf(res, res.pieceOf.get(row.id) ?? "")
        .find((s) => s.startMs === start?.getTime());
      length = slot?.durationMinutes ?? length;
    } else if (flexible && start && (startChanged || durationChanged))
      res = await this.scheduler.plan(user, now, {
        hold: { id: row.id, start, durationMinutes },
      });

    const next: SessionRow = {
      ...row,
      ...(dto.title !== undefined && { title: dto.title }),
      ...(dto.note !== undefined && { note: dto.note }),
      ...(dto.location !== undefined && { location: dto.location }),
      ...(dto.reminderMinutes && { reminderMinutes: dto.reminderMinutes }),
      durationMinutes: length,
      deadline,
      scheduledStartTime: start,
      notBefore,
      windows,
      clocks: clocks?.length ? (clocks as unknown as Prisma.JsonArray) : null,
      days,
    };
    // A retime by hand detaches the row from series-wide changes and the steward.
    const retimed = startChanged || replace || durationChanged;
    return { row, next, res, moved, replace, retimed };
  }

  /** Whether a row of this length at `start` ends by its deadline and clear of fixed time. */
  private async fitsAt(
    user: User,
    start: Date,
    durationMinutes: number,
    deadline: Date | null,
  ): Promise<boolean> {
    const end = start.getTime() + durationMinutes * MS_PER_MINUTE;
    if (deadline && end > deadline.getTime()) return false;
    const busy = await this.scheduler.busy(user, start, new Date(end));
    return !busy.some((b) => start.getTime() < b.end && end > b.start);
  }

  /** Marks a placed flexible session done, once. Teaches the placer when the completion is trustworthy. */
  async complete(
    id: string,
    user: User,
    now = new Date(),
  ): Promise<SharedSession> {
    const row = await this.placed(id, user);
    if (row.completedAt) return toSessionDto(row);
    assertNotClosed(row, user.timezone, now);
    const taught =
      now.getTime() >= completionOpensAt(startOf(row), row.durationMinutes) &&
      (await this.teachesDone(row, row.durationMinutes));
    const claimed = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.session.updateMany({
        where: { id: row.id, userId: user.id, completedAt: null },
        data: { completedAt: now, detached: true },
      });
      if (count === 0) return false;
      await tx.sessionEvent.create({
        data: completeEventData({
          sessionId: row.id,
          userId: user.id,
          row,
          taught,
        }),
      });
      return true;
    });
    if (!claimed)
      return toSessionDto(await findSession(this.prisma, { id }, user, id));
    recordSessionEvent(SessionEventType.COMPLETE);
    // shortcut: a placer outage during complete drops that signal; concurrent check-ins can lose an arm update.
    if (taught)
      await this.scheduler.learn(
        row,
        user,
        row.scheduledStartTime as Date,
        "DONE",
      );
    return toSessionDto({ ...row, completedAt: now });
  }

  /**
   * Finishes a task and places its remainder right after the time worked. In
   * progress, the row is cut to that time; ended, the row keeps its length.
   */
  async continue(
    id: string,
    user: User,
    now = new Date(),
  ): Promise<ContinueSessionResponse> {
    const row = await this.placed(id, user);
    if (row.type !== "TASK" || isSynced(row))
      throw new BadRequestException("Only a task can be continued");
    if (row.completedAt) throw new BadRequestException("Already finished");
    if (isUrgent(row.deadline, now))
      throw new ConflictException("Due too soon to defer");
    assertContinueWindow(row, user.timezone, now);
    const start = row.scheduledStartTime as Date;
    const end = start.getTime() + row.durationMinutes * MS_PER_MINUTE;
    const elapsed = (now.getTime() - start.getTime()) / MS_PER_MINUTE;
    const ended = now.getTime() >= end;
    const cut = ended
      ? row.durationMinutes
      : Math.min(row.durationMinutes, roundDuration(elapsed));
    const followDuration = ended
      ? row.durationMinutes
      : Math.max(DURATION_STEP_MINUTES, row.durationMinutes - cut);
    const notBefore = new Date(
      Math.max(now.getTime(), start.getTime() + cut * MS_PER_MINUTE),
    );
    const taught =
      elapsed * 10 >= row.durationMinutes * 3 &&
      (await this.teachesDone(row, cut));
    const kind = await this.scheduler.kindOf(user.id, row);

    const followId = randomUUID();
    // zen: both halves are one plan, so the cut one is not read as the whole length
    const planGroupId = row.planGroupId ?? (!row.seriesId && row.source === "USER" ? row.id : null);
    const res = await this.scheduler.plan(user, now, {
      adds: [
        {
          id: followId,
          kind,
          durationMinutes: followDuration,
          deadline: row.deadline as Date,
          notBefore,
          windows: row.windows as SessionWindow[],
          clocks: row.clocks as Clock[] | null,
          days: row.days,
        },
      ],
      stay: [row.id],
    });
    const slots = this.scheduler.slotsOf(res, followId);
    if (!slots.length)
      throw new ConflictException("No free time before the deadline");
    const followUp = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.session.updateMany({
        where: { id: row.id, userId: user.id, completedAt: null },
        data: { completedAt: now, durationMinutes: cut, detached: true, planGroupId },
      });
      if (count === 0) throw new BadRequestException("Already finished");
      const next: SessionRow[] = [];
      for (const [i, slot] of slots.entries())
        next.push(
          await tx.session.create({
            data: {
              id: i === 0 ? followId : randomUUID(),
              userId: user.id,
              type: "TASK",
              source: "USER",
              title: row.title,
              note: row.note,
              location: row.location,
              reminderMinutes: row.reminderMinutes,
              durationMinutes: slot.durationMinutes,
              deadline: row.deadline,
              scheduledStartTime: new Date(slot.startMs),
              proposedStartTime: new Date(slot.startMs),
              notBefore,
              windows: row.windows,
              clocks:
                row.clocks === null
                  ? Prisma.DbNull
                  : (row.clocks as Prisma.InputJsonValue),
              days: row.days,
              prepForSessionId: row.prepForSessionId,
              planGroupId: planGroupId ?? (slots.length > 1 ? followId : null),
              guessed: row.guessed,
            },
          }),
        );
      const { writes, events } = this.scheduler.writesOf(user.id, res, tx);
      for (const write of writes) await write;
      recordSessionEvent(SessionEventType.SYSTEM_MOVE, events);
      await tx.sessionEvent.create({
        data: completeEventData({
          sessionId: row.id,
          userId: user.id,
          row,
          taught,
        }),
      });
      return next[0];
    });
    recordSessionEvent(SessionEventType.COMPLETE);
    if (taught)
      await this.scheduler.learn(
        { ...row, durationMinutes: cut },
        user,
        start,
        "DONE",
      );
    return {
      session: toSessionDto({ ...row, completedAt: now, durationMinutes: cut }),
      followUp: toSessionDto(followUp),
    };
  }

  /** Moves one placed task off its slot: the plan finds it another. Returns the diff. */
  async later(id: string, user: User, now = new Date()): Promise<StewardDiff> {
    const row = await this.placed(id, user);
    if (row.completedAt)
      throw new BadRequestException("A finished session can't be moved");
    if (isUrgent(row.deadline, now))
      throw new ConflictException("Due too soon to defer");
    const res = await this.scheduler.plan(user, now, { later: row.id });
    await this.scheduler.commit(user, res);
    await this.prisma.session.updateMany({
      where: { id: row.id, userId: user.id },
      data: { detached: true },
    });
    return this.scheduler.diffOf(res);
  }

  /**
   * A line edit across a series: the row it was made on (`one`), the rows from
   * it on (`following`) or up to `until` (`range`). Writes SYSTEM_MOVE events
   * under one plan id, so `undo` reverts the whole edit.
   */
  async patchSeries(
    seriesId: string,
    dto: SeriesPatchDto,
    user: User,
  ): Promise<SeriesPatchResponse> {
    const rows = await this.prisma.session.findMany({
      where: { userId: user.id, seriesId, deleted: false },
      orderBy: { scheduledStartTime: "asc" },
    });
    const from = rows.find((r) => r.id === dto.fromSessionId);
    if (!from)
      throw new NotFoundException(
        `Cannot find series row ${dto.fromSessionId}`,
      );
    // zen: words alone, past and done rows too; the reply carries the old ones for Undo
    if (dto.scope === "all" || dto.restore) {
      const was = await this.seriesText(rows, from, dto, user);
      return { planId: "", changed: was.length, added: 0, removed: 0, was };
    }
    const { edits, removed, added } = seriesChanges(
      rows,
      from,
      dto,
      user.timezone,
    );
    if (dto.dryRun)
      return {
        planId: "",
        changed: edits.length,
        added: added.length,
        removed: removed.length,
        spans: [...edits, ...added].map((e) => ({
          start: new Date(e.startMs).toISOString(),
          durationMinutes: e.durationMinutes,
        })),
      };
    const was = await this.seriesText(rows, from, dto, user);
    const planId = randomUUID();
    const writes: Prisma.PrismaPromise<unknown>[] = [];
    const events: Prisma.SessionEventUncheckedCreateInput[] = [];
    if (dto.scope === "one")
      writes.push(
        this.prisma.session.updateMany({
          where: { id: from.id, userId: user.id },
          data: { detached: true },
        }),
      );
    const template = templateOf(rows);
    // zen: a series moved to other days drops as many occurrences as it adds: a task due at one follows it.
    const heirs = new Map<string, { id: string; startMs: number }>();
    const gone = [...removed].sort((a, b) => startOf(a) - startOf(b));
    const come = [...added].sort((a, b) => a.startMs - b.startMs);
    const newIds = new Map(added.map((a) => [a, randomUUID()]));
    if (gone.length === come.length)
      gone.forEach((r, i) =>
        heirs.set(r.id, { id: newIds.get(come[i])!, startMs: come[i].startMs }),
      );
    for (const add of added) {
      const id = newIds.get(add)!;
      const start = new Date(add.startMs);
      const flexible = template.deadline !== null;
      writes.push(
        this.prisma.session.create({
          data: {
            id,
            userId: user.id,
            type: template.type,
            source: template.source,
            title: template.title,
            note: template.note,
            location: template.location,
            reminderMinutes: template.reminderMinutes,
            windows: template.windows,
            clocks:
              template.clocks === null
                ? Prisma.DbNull
                : (template.clocks as Prisma.InputJsonValue),
            prepForSessionId: template.prepForSessionId,
            seriesId: template.seriesId,
            guessed: !dto.durationMinutes && template.guessed,
            durationMinutes: add.durationMinutes,
            scheduledStartTime: start,
            proposedStartTime: flexible ? start : null,
            notBefore: flexible
              ? minutesToUtc(add.day, 0, user.timezone)
              : null,
            deadline: flexible
              ? minutesToUtc(addDaysStr(add.day, 1), 0, user.timezone)
              : null,
          },
        }),
      );
      events.push(
        planEvent({
          userId: user.id,
          sessionId: id,
          planId,
          reason: "moved",
          before: null,
          after: {
            start: add.startMs,
            durationMinutes: add.durationMinutes,
            type: template.type,
          },
        }),
      );
    }
    for (const { row, startMs, durationMinutes } of edits) {
      const start = new Date(startMs);
      writes.push(
        this.prisma.session.updateMany({
          where: {
            id: row.id,
            userId: user.id,
            deleted: false,
            completedAt: null,
          },
          data: {
            scheduledStartTime: start,
            durationMinutes,
            proposedStartTime: start,
            ...(dto.durationMinutes && { guessed: false }),
          },
        }),
        this.scheduler.moveLinked(user.id, row.id, startOf(row), startMs),
      );
      events.push(
        planEvent({
          userId: user.id,
          sessionId: row.id,
          planId,
          reason: "moved",
          before: {
            start: startOf(row),
            durationMinutes: row.durationMinutes,
            type: row.type,
            detached: row.detached,
          },
          after: { start: startMs, durationMinutes, type: row.type },
        }),
      );
    }
    for (const row of removed) {
      writes.push(
        this.prisma.session.updateMany({
          where: {
            id: row.id,
            userId: user.id,
            deleted: false,
            completedAt: null,
          },
          data: { deleted: true },
        }),
      );
      const heir = heirs.get(row.id);
      if (heir)
        writes.push(
          this.scheduler.moveLinked(
            user.id,
            row.id,
            startOf(row),
            heir.startMs,
            heir.id,
          ),
        );
      events.push(
        planEvent({
          userId: user.id,
          sessionId: row.id,
          planId,
          reason: "moved",
          before: {
            start: startOf(row),
            durationMinutes: row.durationMinutes,
            type: row.type,
          },
          after: null,
          heir,
        }),
      );
    }
    if (writes.length) {
      for (const data of events)
        writes.push(this.prisma.sessionEvent.create({ data }));
      await this.prisma.$transaction(writes);
      recordSessionEvent(SessionEventType.SYSTEM_MOVE, events.length);
    }
    return {
      planId,
      changed: edits.length,
      added: added.length,
      removed: removed.length,
      was,
    };
  }

  /** zen: writes `text` to the rows in scope, or `restore` to the rows it names; returns the words they had. */
  private async seriesText(
    rows: Session[],
    from: Session,
    dto: SeriesPatchDto,
    user: User,
  ): Promise<({ id: string } & SeriesText)[]> {
    const text = dto.text;
    if (text?.title !== undefined && !text.title.trim())
      throw new BadRequestException("title should not be empty");
    const next = dto.restore
      ? dto.restore.filter((r) => rows.some((x) => x.id === r.id))
      : text
        ? rows
            .filter((r) =>
              dto.scope === "all"
                ? true
                : dto.scope === "one"
                  ? r.id === from.id
                  : startOf(r) >= startOf(from),
            )
            .map((r) => ({ id: r.id, ...text }))
        : [];
    const pick = (o: SeriesText): SeriesText => ({
      ...(o.title !== undefined && { title: o.title }),
      ...(o.note !== undefined && { note: o.note }),
      ...(o.location !== undefined && { location: o.location }),
      ...(o.reminderMinutes !== undefined && { reminderMinutes: o.reminderMinutes }),
    });
    const was = next.map((n) => {
      const row = rows.find((r) => r.id === n.id)!;
      const keys = Object.keys(pick(n)) as (keyof SeriesText)[];
      return { id: n.id, ...Object.fromEntries(keys.map((k) => [k, row[k]])) };
    });
    await this.prisma.$transaction(
      next.map((n) =>
        this.prisma.session.updateMany({
          where: { id: n.id, userId: user.id, deleted: false },
          data: pick(n),
        }),
      ),
    );
    return was;
  }

  /** Reverts a steward diff whose changes have not started yet. */
  async undo(
    planId: string,
    user: User,
    now = new Date(),
  ): Promise<StewardUndo> {
    return this.scheduler.undo(user, planId, now);
  }

  /** A flexible session that is placed: it has a deadline and a start. */
  private async placed(id: string, user: User): Promise<SessionRow> {
    const row = await findSession(this.prisma, { id }, user, id);
    if (row.deadline === null || row.scheduledStartTime === null)
      throw new BadRequestException("Only a placed task can be finished");
    return row;
  }

  /**
   * Whether a DONE over `[start, start + durationMinutes)` may teach: not
   * back-filled, not moved after its start, and no other completed session overlaps it.
   */
  private async teachesDone(
    row: SessionRow,
    durationMinutes: number,
  ): Promise<boolean> {
    const start = row.scheduledStartTime as Date;
    if (
      row.createdAt > start ||
      (row.lastMovedAt !== null && row.lastMovedAt > start)
    )
      return false;
    const near = await this.prisma.session.findMany({
      where: {
        userId: row.userId,
        deleted: false,
        completedAt: { not: null },
        id: { not: row.id },
        scheduledStartTime: {
          gte: new Date(start.getTime() - DAY_MS),
          lt: new Date(start.getTime() + durationMinutes * MS_PER_MINUTE),
        },
      },
      select: { scheduledStartTime: true, durationMinutes: true },
    });
    return !near.some(
      (o) =>
        (o.scheduledStartTime as Date).getTime() +
          o.durationMinutes * MS_PER_MINUTE >
        start.getTime(),
    );
  }

  /** Soft-deletes the row, and the prep of a lecture or exam. A placed TASK that has not started is recorded as DELETE. */
  async remove(
    id: string,
    user: User,
    now = new Date(),
  ): Promise<RemoveSessionResponse> {
    const row = await findSession(this.prisma, { id }, user, id);
    const unstarted =
      row.type === "TASK" &&
      !!row.scheduledStartTime &&
      row.scheduledStartTime > now;
    await this.prisma.$transaction(async (tx) => {
      await tx.session.update({
        where: { id: row.id },
        // zen: `dismissed` tells the student's delete from one the phone calendar sync made.
        data: { deleted: true, dismissed: true },
      });
      if (unstarted)
        await tx.sessionEvent.create({
          data: deleteEventData({ sessionId: row.id, userId: user.id, row }),
        });
    });
    if (unstarted) recordSessionEvent(SessionEventType.DELETE);
    return {
      id,
      removedPrepIds: await removePrep(
        this.prisma,
        { prepForSessionId: id },
        user,
      ),
    };
  }
}
