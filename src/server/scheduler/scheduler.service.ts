import {
  ConflictException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "../nest";
import { minutesToUtc } from "../common/utils";
import { uuid as randomUUID } from "@/server/prisma/store";
import {
  allowedRanges,
  floorDuration,
  SLOT_MINUTES,
  taskKindOf,
  URGENT_MS,
  type Change,
  type ChangeReason,
  type Clock,
  type IntervalMs,
  type Learned,
  type Piece,
  type PlanRequest,
  type PlanResponse,
  type SessionWindow,
  type Slot,
  type StewardDiff,
  type StewardUndo,
  type TaskKind,
} from "@/shared";
import { inDay } from "@/steward";
import {
  Prisma,
  SessionEventType,
  type Session,
  type User,
} from "../generated/prisma";
import { PrismaService } from "../prisma/prisma.service";
import { keptEventData, recordSessionEvent } from "../sessions/session-events";
import { fitSize } from "../prep/sizing";
import { LEAD_MINUTES, SCAN_CAP_DAYS, SIT_MAX, SIT_MIN } from "./constants";
import { PythonClient } from "./python.client";
import { DAY_MS, localDateStr, localMinutesOfDay, MS_PER_MINUTE } from "./time";
import type { Interval } from "./types";

/** Calendar hold kept free on each side of fixed busy time. */
/** A fixed block this short is a sliver that never blocks placement. */
const SLIVER_MINUTES = 15;
/** Python's request limits: 400 pieces (one is the new one), 2000 fixed blocks. */
const MAX_ROWS = 399;
const MAX_FIXED = 2000;
/** Kept proposals settled per solve. */
const MAX_SETTLE = 50;

const ms = (d: Date) => d.getTime();
const iso = (n: number) => new Date(n);
const startMs = (r: Pick<Session, "scheduledStartTime">) =>
  ms(r.scheduledStartTime as Date);
const endMs = (r: Pick<Session, "scheduledStartTime" | "durationMinutes">) =>
  startMs(r) + r.durationMinutes * MS_PER_MINUTE;

/** What decides a session's kind. */
type Kinded = Pick<Session, "title" | "type"> & {
  prepForSessionId?: string | null;
};

/** Where a piece may sit. Absent or empty means any time. */
export interface PlanBounds {
  windows?: SessionWindow[];
  clocks?: Clock[] | null;
  /** Local `YYYY-MM-DD`. */
  days?: string[];
}

/** The placer's bounds of a piece: allowed minutes of day and local days. Left out when open. */
export function boundsOf(b: PlanBounds): Pick<Piece, "ranges" | "days"> {
  const ranges = allowedRanges(b.windows ?? [], b.clocks ?? []);
  const days = (b.days ?? []).map((d) => Date.parse(d) / DAY_MS);
  return {
    ...(ranges.length ? { ranges } : {}),
    ...(days.length ? { days } : {}),
  };
}

/** A stored row's bounds, as its piece takes them. */
const rowBounds = (r: Session): PlanBounds => ({
  windows: r.windows as SessionWindow[],
  clocks: r.clocks as Clock[] | null,
  days: r.days,
});

/** A flexible piece the caller adds: a new task, or a prep plan's total work. */
export interface PlanAdd extends PlanBounds {
  id: string;
  kind: TaskKind;
  durationMinutes: number;
  deadline: Date;
  /** A stated earliest start: nothing is placed before it. */
  notBefore?: Date | null;
  /** A soft earliest start, dropped when nothing after it fits. Absent, and with no stated start ahead, the lead applies unless the piece is urgent. */
  preferAfter?: Date | null;
  /** A guessed length may shrink to this, a multiple of 5 at most `durationMinutes`. */
  minWorkMinutes?: number;
  /** Shortest sitting, a multiple of 5 at most `maxSit`; default `SIT_MIN`. */
  minSit?: number;
  /** Longest sitting, a multiple of 5; default `SIT_MAX`. */
  maxSit?: number;
  /** Sittings the student set: kept as they are, part of `durationMinutes`; the placer fills the rest. */
  held?: Slot[];
}

export interface PlanOptions {
  /** New pieces placed in this one call, such as every occurrence of a repeat. */
  adds?: PlanAdd[];
  /** Rows the plan leaves out; the caller saves them itself. */
  stay?: string[];
  /** Rows whose pieces are re-placed; every other piece keeps its place. */
  open?: string[];
  /** A row to move: its slot is blocked and its time is planned again. */
  later?: string;
  /** zen: sittings that ended undone: each is placed again on its own. */
  missed?: string[];
  /** A row the user placed by hand: left out of the plan, its new time blocked so flexible pieces move off it. */
  hold?: { id: string; start: Date; durationMinutes: number };
  /** A row edited to a new length, deadline and earliest start; the plan sizes it. */
  edit?: PlanBounds & {
    id: string;
    durationMinutes: number;
    deadline: Date;
    notBefore?: Date | null;
    /** The edit names a new time, so the row moves even once started, ended or overdue. */
    move?: boolean;
  };
  /** Time other unsaved items already take, blocked like fixed time. */
  taken?: Slot[];
  /** Loaded calendar state shared across sequential preview or repeat placements. */
  snapshot?: PlanSnapshot;
}

/** In-memory view of a user's schedule, evolved across batch preview or repeat steps without extra queries. */
export interface PlanSnapshot {
  rows: Session[];
  parents: Map<string, Session["type"]>;
  busy: Interval[];
  learned: Learned;
}

/** A computed plan, not yet saved. */
export interface PlanResult {
  planId: string;
  /** Changed pieces, from the placer, with the title of each. */
  changes: Change[];
  /** Pieces the placer could not place for now. */
  later: string[];
  /** Live rows of each piece, earliest first; the slots of a change map to them in order. */
  rows: Map<string, Session[]>;
  /** The piece each live row belongs to. */
  pieceOf: Map<string, string>;
}

/** A row's start and length as an event records them. */
type Snap = {
  start: number;
  durationMinutes: number;
  type: Session["type"];
  /** Set when an edit changes it, so undo can put it back. */
  detached?: boolean;
};

/** The placer cannot answer (unset, unreachable, or switched off). Nothing is written. */
const degraded = () =>
  new ServiceUnavailableException({
    code: "SCHEDULER_DEGRADED",
    message: "Scheduling is unavailable, try again shortly",
  });

/** The `SessionEvent` of one steward change: a move, a new sitting, or a sitting removed. */
export function planEvent(args: {
  userId: string;
  sessionId: string;
  planId: string;
  reason: ChangeReason;
  before: Snap | null;
  after: Snap | null;
  /** zen: the new occurrence that took the place of a removed one. */
  heir?: { id: string; startMs: number };
}): Prisma.SessionEventUncheckedCreateInput {
  const { before, after, planId, reason } = args;
  return {
    sessionId: args.sessionId,
    userId: args.userId,
    eventType: SessionEventType.SYSTEM_MOVE,
    oldSnapshot: before
      ? {
          scheduledStartTime: iso(before.start).toISOString(),
          durationMinutes: before.durationMinutes,
          type: before.type,
          ...(before.detached !== undefined && { detached: before.detached }),
        }
      : undefined,
    newSnapshot: after
      ? {
          scheduledStartTime: iso(after.start).toISOString(),
          durationMinutes: after.durationMinutes,
          type: after.type,
          planId,
          reason,
        }
      : { deleted: true, planId, reason, ...(args.heir && { heir: args.heir }) },
  };
}

/** A new sitting copied from the row it splits: same task, its own start and length. */
function sittingOf(
  src: Session,
  id: string,
  slot: Slot,
  planGroupId: string,
): Prisma.SessionUncheckedCreateInput {
  const start = iso(slot.startMs);
  return {
    id,
    userId: src.userId,
    type: src.type,
    source: src.source,
    title: src.title,
    note: src.note,
    location: src.location,
    reminderMinutes: src.reminderMinutes,
    durationMinutes: slot.durationMinutes,
    deadline: src.deadline,
    notBefore: src.notBefore,
    windows: src.windows,
    clocks: src.clocks === null ? Prisma.DbNull : src.clocks,
    days: src.days,
    prepForSessionId: src.prepForSessionId,
    lmsCourseId: src.lmsCourseId,
    seriesId: src.seriesId,
    guessed: src.guessed,
    planGroupId,
    scheduledStartTime: start,
    proposedStartTime: start,
  };
}

/** Placement: gathers the flexible pieces, calls the Python placer, saves the diff and undoes it. No ranking here. */
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly python: PythonClient,
  ) {}

  /** Loads flexible rows, fixed busy time and learned state once for a multi-step plan. */
  async loadSnapshot(
    user: Pick<User, "id" | "timezone">,
    now: Date,
    horizonMs = ms(now) + SCAN_CAP_DAYS * DAY_MS,
  ): Promise<PlanSnapshot> {
    const at = ms(now);
    const rows = await this.prisma.session.findMany({
      where: {
        userId: user.id,
        deleted: false,
        type: { in: ["TASK", "ASSIGNMENT"] },
        deadline: { not: null },
        scheduledStartTime: {
          gte: iso(at - 2 * DAY_MS),
          lte: iso(horizonMs),
        },
      },
      orderBy: { scheduledStartTime: "asc" },
      take: MAX_ROWS,
    });
    const parents = await this.parentTypes(
      user.id,
      rows.map((r) => r.prepForSessionId),
    );
    const busy = await this.busy(user, now, iso(horizonMs));
    const learned = await this.loadLearned(user.id);
    return { rows, parents, busy, learned };
  }

  /** Evolves a snapshot in memory with a plan's moves plus any newly placed rows or fixed intervals. */
  applyToSnapshot(
    snapshot: PlanSnapshot,
    res: PlanResult | null,
    addedRows: Session[] = [],
    addedFixed: Interval[] = [],
  ): void {
    if (res) {
      const byId = new Map(snapshot.rows.map((r) => [r.id, r]));
      for (const c of res.changes) {
        const rows = res.rows.get(c.id);
        if (!rows || c.to.length === 0) continue;
        const key = rows[0].planGroupId ?? rows[0].id;
        const grouped = rows.length > 1 || c.to.length > 1;
        c.to.forEach((slot, i) => {
          const start = iso(slot.startMs);
          if (i < rows.length) {
            const cur = byId.get(rows[i].id) ?? rows[i];
            byId.set(cur.id, {
              ...cur,
              scheduledStartTime: start,
              durationMinutes: slot.durationMinutes,
              proposedStartTime: start,
              ...(grouped && { planGroupId: key }),
            });
          } else {
            const like =
              rows[Math.floor(((i + 0.5) * rows.length) / c.to.length)];
            const extraId = randomUUID();
            byId.set(extraId, {
              ...like,
              id: extraId,
              scheduledStartTime: start,
              durationMinutes: slot.durationMinutes,
              proposedStartTime: start,
              planGroupId: key,
            });
          }
        });
        for (const extra of rows.slice(c.to.length)) byId.delete(extra.id);
      }
      snapshot.rows = [...byId.values()];
    }
    if (addedRows.length) snapshot.rows.push(...addedRows);
    snapshot.rows.sort((a, b) => startMs(a) - startMs(b));
    if (addedFixed.length) snapshot.busy.push(...addedFixed);
  }

  /**
   * Replans every flexible piece in the horizon in one pass and returns the
   * diff without saving it. Pieces whose time is still free and near are held;
   * the rest are placed by deadline. Throws SCHEDULER_DEGRADED when the placer
   * cannot answer.
   */
  async plan(
    user: Pick<User, "id" | "timezone">,
    now: Date,
    opts: PlanOptions = {},
  ): Promise<PlanResult> {
    const at = ms(now);
    const capMs = at + SCAN_CAP_DAYS * DAY_MS;
    const hold = opts.hold;
    const movingId = opts.later ?? (opts.edit?.move ? opts.edit.id : undefined);
    const exclude = new Set([...(opts.stay ?? []), ...(hold ? [hold.id] : [])]);
    const snapshot = opts.snapshot;
    const missed = new Set(opts.missed);
    const asked = (r: Session) => r.id === movingId || missed.has(r.id);
    const readAnyAge = [...missed, ...(movingId ? [movingId] : [])];
    const rows = snapshot
      ? snapshot.rows
          .filter(
            (r) =>
              !r.deleted &&
              r.deadline !== null &&
              !exclude.has(r.id) &&
              (asked(r) ||
                (startMs(r) >= at - 2 * DAY_MS && startMs(r) <= capMs)),
          )
          .slice(0, MAX_ROWS)
      : await this.prisma.session.findMany({
          where: {
            userId: user.id,
            deleted: false,
            type: { in: ["TASK", "ASSIGNMENT"] },
            deadline: { not: null },
            // A row asked to move is read however long ago it started.
            OR: [
              {
                scheduledStartTime: {
                  gte: iso(at - 2 * DAY_MS),
                  lte: iso(capMs),
                },
              },
              ...(readAnyAge.length ? [{ id: { in: readAnyAge } }] : []),
            ],
            id: { notIn: [...exclude] },
          },
          orderBy: { scheduledStartTime: "asc" },
          take: MAX_ROWS,
        });
    const parents = snapshot
      ? snapshot.parents
      : await this.parentTypes(
          user.id,
          rows.map((r) => r.prepForSessionId),
        );
    // A row the user placed by hand (detached) keeps its time unless this call moves it; once started it is a closed piece, so a sooner-due task may defer it or cut it at now.
    const frozen = (r: Session) =>
      r.detached &&
      startMs(r) > at &&
      r.id !== movingId &&
      r.id !== opts.edit?.id;
    const pinned = (r: Session) =>
      frozen(r) ||
      !!r.completedAt ||
      endMs(r) <= at ||
      asked(r);
    const siblings = new Map<string, Session[]>();
    for (const r of rows) {
      const key = r.planGroupId ?? r.seriesId ?? r.id;
      siblings.set(key, [...(siblings.get(key) ?? []), r]);
    }
    // Stages are titled in start order, so a piece stays between the siblings it does not move with.
    type Run = { live: Session[]; afterMs: number; beforeMs: number };
    const runs: Run[] = [];
    for (const set of siblings.values()) {
      let run: Run | undefined;
      set.forEach((r, i) => {
        // The end of the nearest sibling before `r` and the start of the nearest after, among those passing `ok`.
        const near = (ok: (s: Session) => boolean) => ({
          afterMs: set.slice(0, i).filter(ok).map(endMs).pop() ?? 0,
          beforeMs:
            set
              .slice(i + 1)
              .filter(ok)
              .map(startMs)[0] ?? Infinity,
        });
        if (asked(r)) runs.push({ live: [r], ...near(() => true) });
        if (pinned(r)) run = undefined;
        else if (run && r.planGroupId) run.live.push(r);
        else runs.push((run = { live: [r], ...near(pinned) }));
      });
    }

    // A held sitting or dragged row is placed by hand: rows it lands on are planned again to move off it.
    const heldSpans: [number, number][] = [
      ...(hold
        ? [
            [
              ms(hold.start),
              ms(hold.start) + hold.durationMinutes * MS_PER_MINUTE,
            ] as [number, number],
          ]
        : []),
      ...(opts.adds ?? [])
        .flatMap((a) => a.held ?? [])
        .map((h): [number, number] => [
          h.startMs,
          h.startMs + h.durationMinutes * MS_PER_MINUTE,
        ]),
    ];
    const underHeld = (r: Session) =>
      heldSpans.some(([a, b]) => startMs(r) < b && endMs(r) > a);
    // zen: only a sitting still ahead gives way
    const gives = (r: Session) => underHeld(r) && startMs(r) > at;
    const edit = opts.edit;
    const eff = (r: Session) =>
      edit?.id === r.id
        ? {
            minutes: edit.durationMinutes,
            deadline: edit.deadline,
            notBefore:
              edit.notBefore !== undefined ? edit.notBefore : r.notBefore,
          }
        : {
            minutes: r.durationMinutes,
            deadline: r.deadline as Date,
            notBefore: r.notBefore,
          };
    const pieces: Piece[] = [];
    // Pieces whose deadline counts as the cap: placing past the cap is not late.
    const capped = new Set<string>();
    const fixed: IntervalMs[] = [];
    const rowsOf = new Map<string, Session[]>();
    const pieceOf = new Map<string, string>();
    // Overdue or detached future rows are not planned, and their time stays blocked.
    const block = (r: Session) =>
      fixed.push({
        startMs: startMs(r),
        endMs: endMs(r),
      });
    for (const r of rows)
      if (frozen(r) && !r.completedAt && endMs(r) > at) block(r);
    if (hold)
      fixed.push({
        startMs: ms(hold.start),
        endMs:
          ms(hold.start) + hold.durationMinutes * MS_PER_MINUTE,
      });
    for (const { live, afterMs, beforeMs } of runs) {
      const ownDeadlineMs = Math.min(...live.map((r) => ms(eff(r).deadline)));
      // An overdue row asked to move is still placed; the placer marks it late.
      if (ownDeadlineMs < at && !live.some(asked)) {
        for (const r of live) block(r);
        continue;
      }
      const startsMs = Math.max(
        0,
        ...live.map((r) => {
          const nb = eff(r).notBefore;
          return nb ? ms(nb) : 0;
        }),
      );
      // A sibling bound never holds a row back, and one already passed is dropped.
      const boundMs =
        beforeMs > at ? Math.min(ownDeadlineMs, beforeMs) : ownDeadlineMs;
      const deadlineMs = Math.min(boundMs, capMs);
      if (deadlineMs < boundMs) capped.add(live[0].id);
      const moving = live.find((r) => r.id === movingId);
      // Generated prep keeps the sitting length it was planned with. A user's item keeps its length, never under SIT_MAX.
      const generated = live[0].source !== "USER";
      // A stated start is hard: the student's own, a repeat's day and the Later row. Generated prep's earliest start is a soft preference.
      // A move to named days starts no earlier than the first of them, even past the deadline.
      const asksDay =
        moving && edit?.move && edit.days?.length
          ? minutesToUtc([...edit.days].sort()[0], 0, user.timezone).getTime()
          : 0;
      const hardStart =
        live[0].seriesId || moving || !generated
          ? Math.max(startsMs, asksDay)
          : 0;
      const notBeforeMs = Math.max(hardStart, afterMs);
      const preferMs = hardStart ? 0 : startsMs;
      const id = live[0].id;
      if (moving)
        fixed.push({ startMs: startMs(moving), endMs: endMs(moving) });
      const longest = Math.max(...live.map((r) => eff(r).minutes));
      const grid = Math.ceil(longest / SIT_MIN) * SIT_MIN;
      const work = live.reduce((n, r) => n + eff(r).minutes, 0);
      // zen: a deadline moved closer sizes the task again, as a new one: longer sittings, and less work when the length was a guess.
      const leftMin =
        (deadlineMs - Math.max(at, notBeforeMs)) / MS_PER_MINUTE;
      const tighter = live.some(
        (r) => r.id === edit?.id && edit.deadline < (r.deadline as Date),
      );
      const fit =
        tighter && leftMin >= SLOT_MINUTES
          ? fitSize({ workMinutes: work, maxSit: grid, startDays: 0 }, leftMin)
          : null;
      const guess = !!fit && live.every((r) => r.guessed);
      const workMinutes = guess
        ? Math.min(fit.workMinutes, floorDuration(leftMin))
        : work;
      const kind = kindFor(live[0], parents);
      pieces.push({
        id,
        // zen: revision sent later or missed is redone soon, not spread again; the learner reads both kinds alike
        kind: kind === "EXAM_PREP" && live.some(asked) ? "STUDY" : kind,
        workMinutes,
        ...(guess && { minWorkMinutes: Math.min(SIT_MIN, workMinutes) }),
        arrivalMs: Math.min(...live.map((r) => ms(r.createdAt))),
        deadlineMs,
        notBeforeMs: notBeforeMs > at ? notBeforeMs : undefined,
        preferAfterMs:
          preferMs > at && preferMs > notBeforeMs ? preferMs : undefined,
        awayMs: moving ? startMs(moving) : undefined,
        // zen: a sitting edited on its own stays one block; with no room it goes late and the sheet says so.
        minSit: live.length === 1 && live[0].id === edit?.id ? grid : SIT_MIN,
        // zen: sittings that give way keep their length, two are never joined into one.
        maxSit: Math.max(generated || live.some(gives) ? grid : SIT_MAX, fit?.maxSit ?? grid),
        // zen: not one a held row landed on. Only the edited and listed pieces are re-placed; a later tap places just the sent-away row, so its piece stays closed.
        open:
          live.some(
            (r) => r.id === edit?.id || opts.open?.includes(r.id),
          ) || undefined,
        ...boundsOf(
          edit && live.some((r) => r.id === edit.id)
            ? edit
            : rowBounds(live[0]),
        ),
        slots: live
          // zen: a sitting something else was put on, or a missed one, leaves alone; its siblings keep their times.
          .filter((r) => r !== moving && !gives(r) && !missed.has(r.id))
          .map((r) => ({
            startMs: startMs(r),
            durationMinutes: eff(r).minutes,
          })),
      });
      rowsOf.set(id, live);
      for (const r of live) pieceOf.set(r.id, id);
    }

    const slot = SLOT_MINUTES * MS_PER_MINUTE;
    const soonest = Math.ceil(at / slot) * slot;
    const led = new Set<string>();
    const leadMs = Math.ceil((at + LEAD_MINUTES * MS_PER_MINUTE) / slot) * slot;
    for (const add of opts.adds ?? []) {
      const dueMs = ms(add.deadline);
      if (dueMs > capMs) capped.add(add.id);
      const nb = add.notBefore ? ms(add.notBefore) : 0;
      // The lead fills in for a start nobody stated; a past one, like today's midnight on a repeat, states nothing.
      const prefer = add.preferAfter
        ? ms(add.preferAfter)
        : nb >= at || dueMs - at < URGENT_MS
          ? 0
          : leadMs;
      if (prefer === leadMs) led.add(add.id);
      pieces.push({
        id: add.id,
        kind: add.kind,
        workMinutes: add.durationMinutes,
        ...(add.minWorkMinutes !== undefined && {
          minWorkMinutes: add.minWorkMinutes,
        }),
        arrivalMs: at,
        deadlineMs: Math.min(dueMs, capMs),
        ...(nb > at && { notBeforeMs: nb }),
        ...(prefer > Math.max(at, nb) && { preferAfterMs: prefer }),
        minSit: add.minSit ?? SIT_MIN,
        maxSit: add.maxSit ?? SIT_MAX,
        // A closed piece keeps its slots and places only the work they leave.
        ...(add.held?.length ? { slots: add.held } : { open: true, slots: [] }),
        ...boundsOf(add),
      });
    }

    const horizon = Math.max(capMs, ...pieces.map((p) => p.deadlineMs));
    const busy = snapshot
      ? snapshot.busy
      : await this.busy(user, now, iso(horizon));
    const req: PlanRequest = {
      nowMs: at,
      timezone: user.timezone,
      pieces,
      fixed: [
        ...busy.map((b) => ({ startMs: b.start, endMs: b.end })),
        ...fixed,
        ...(opts.taken ?? []).map((s) => ({
          startMs: s.startMs,
          endMs: s.startMs + s.durationMinutes * MS_PER_MINUTE,
        })),
      ].slice(0, MAX_FIXED),
      learned: snapshot ? snapshot.learned : await this.loadLearned(user.id),
    };

    let res: PlanResponse;
    try {
      res = await this.python.plan(req);
      // zen: the lead gives way when it pushes a first sitting further into the night than starting now would
      const pushed = pieces.filter((p) => {
        const first = res.changes.find((c) => c.id === p.id)?.to[0];
        return (
          led.has(p.id) &&
          !!first &&
          nightWeight(first.startMs, first.durationMinutes, user.timezone) >
            nightWeight(soonest, first.durationMinutes, user.timezone)
        );
      });
      if (pushed.length) {
        for (const p of pushed) delete p.preferAfterMs;
        res = await this.python.plan(req);
      }
    } catch (err) {
      this.logger.warn(
        `planner unavailable for ${user.id}: ${(err as Error).message}`,
      );
      throw degraded();
    }
    // A row sent later never lands past its next sibling; a lone row may still go late.
    const sent = pieces.find((p) => p.id === opts.later);
    const to = res.changes.find((c) => c.id === opts.later);
    const hasNext = runs.some(
      (r) => r.live[0].id === opts.later && r.beforeMs < Infinity,
    );
    const end = (s: Slot) => s.startMs + s.durationMinutes * MS_PER_MINUTE;
    if (
      sent &&
      to &&
      hasNext &&
      (to.reason === "late" || to.to.some((s) => end(s) > sent.deadlineMs))
    )
      throw new ConflictException("No free time before the next step");
    // zen: when fewer sittings are left, the edited row is one of them: it holds the new deadline and the sheet shows it.
    for (const c of res.changes) {
      const live = rowsOf.get(c.id);
      const i = live?.findIndex((r) => r.id === edit?.id) ?? -1;
      if (live && c.to.length && i >= c.to.length)
        live.splice(c.to.length - 1, 0, ...live.splice(i, 1));
    }
    // zen: each sitting keeps the time the plan left it, and the ones that gave way take the new times, whatever day those are. Generated prep stays in stage order.
    for (const c of res.changes) {
      const live = rowsOf.get(c.id);
      if (!live?.some(gives) || live[0].source !== "USER" || !c.to.length) continue;
      const keeps = (r: Session) => !gives(r) && c.to.some((s) => s.startMs === startMs(r));
      const stay = new Map(live.filter(keeps).map((r) => [startMs(r), r]));
      const gave = live.filter((r) => !keeps(r));
      const paired = c.to.map((s) => ({ s, row: stay.get(s.startMs) ?? gave.shift() }));
      // `writesOf` pairs by index: a slot with no row makes one, a row with no slot goes.
      c.to = [...paired.filter((p) => p.row), ...paired.filter((p) => !p.row)].map((p) => p.s);
      rowsOf.set(c.id, [...paired.flatMap((p) => p.row ?? []), ...gave]);
      if (c.reason === "split" && c.to.length === live.length) c.reason = "moved";
    }
    return {
      planId: randomUUID(),
      changes: res.changes.map((c) => ({
        ...c,
        ...(c.reason === "late" && capped.has(c.id) && { reason: "moved" }),
        title: rowsOf.get(c.id)?.[0]?.title ?? "",
      })),
      later: res.later,
      rows: rowsOf,
      pieceOf,
    };
  }

  /** The slots the plan gives a piece. Empty when it is unchanged or deferred. */
  slotsOf(res: PlanResult, id: string): Slot[] {
    return res.changes.find((c) => c.id === id)?.to ?? [];
  }

  /** The start the plan gives a saved row: its current start when unchanged. Null when the plan merges it away. */
  startOf(res: PlanResult, rowId: string): Date | null {
    const pieceId = res.pieceOf.get(rowId);
    if (!pieceId) return null;
    const rows = res.rows.get(pieceId) ?? [];
    const idx = rows.findIndex((r) => r.id === rowId);
    const change = res.changes.find((c) => c.id === pieceId);
    if (!change || change.to.length === 0) return rows[idx].scheduledStartTime;
    const slot = change.to[idx];
    return slot ? iso(slot.startMs) : null;
  }

  /** The diff a client shows. */
  diffOf(res: PlanResult): StewardDiff {
    return { planId: res.planId, changes: res.changes, later: res.later };
  }

  /** Saves a plan in one transaction. Each change is logged as a SYSTEM_MOVE carrying the plan id. */
  async commit(user: Pick<User, "id">, res: PlanResult): Promise<void> {
    const { writes, events } = this.writesOf(user.id, res);
    if (!writes.length) return;
    await this.prisma.$transaction(writes);
    recordSessionEvent(SessionEventType.SYSTEM_MOVE, events);
  }

  /**
   * The writes that save a plan, for one `$transaction`. A change gives its
   * rows their slots in start order; extra slots become new sittings, and rows
   * left over are removed. Deferred pieces keep their rows.
   */
  writesOf(
    userId: string,
    res: PlanResult,
    db: Pick<PrismaService, "session" | "sessionEvent"> = this.prisma,
  ): { writes: Prisma.PrismaPromise<unknown>[]; events: number } {
    const writes: Prisma.PrismaPromise<unknown>[] = [];
    let events = 0;
    const log = (
      sessionId: string,
      before: Snap | null,
      after: Snap | null,
      reason: ChangeReason,
    ) => {
      events++;
      writes.push(
        db.sessionEvent.create({
          data: planEvent({
            userId,
            sessionId,
            planId: res.planId,
            reason,
            before,
            after,
          }),
        }),
      );
    };
    for (const c of res.changes) {
      const rows = res.rows.get(c.id);
      if (!rows || c.to.length === 0) continue;
      const key = rows[0].planGroupId ?? rows[0].id;
      const group =
        rows.length > 1 || c.to.length > 1 ? { planGroupId: key } : {};
      c.to.forEach((slot, i) => {
        const start = iso(slot.startMs);
        // Prep sittings are titled by stage: fewer or more of them still spread over the stages.
        const like = rows[Math.floor(((i + 0.5) * rows.length) / c.to.length)];
        if (i < rows.length) {
          const row = rows[i];
          const before = {
            start: startMs(row),
            durationMinutes: row.durationMinutes,
            type: row.type,
          };
          const after = {
            start: slot.startMs,
            durationMinutes: slot.durationMinutes,
            type: row.type,
          };
          writes.push(
            db.session.updateMany({
              where: { id: row.id, userId, deleted: false, completedAt: null },
              data: {
                scheduledStartTime: start,
                durationMinutes: slot.durationMinutes,
                proposedStartTime: start,
                ...(like.title !== row.title && { title: like.title }),
                ...group,
              },
            }),
          );
          if (
            before.start !== after.start ||
            before.durationMinutes !== after.durationMinutes
          )
            log(row.id, before, after, c.reason);
          return;
        }
        const id = randomUUID();
        writes.push(
          db.session.create({
            data: { ...sittingOf(rows[0], id, slot, key), title: like.title },
          }),
        );
        log(
          id,
          null,
          {
            start: slot.startMs,
            durationMinutes: slot.durationMinutes,
            type: rows[0].type,
          },
          c.reason,
        );
      });
      for (const row of rows.slice(c.to.length)) {
        writes.push(
          db.session.updateMany({
            where: { id: row.id, userId, deleted: false, completedAt: null },
            data: { deleted: true },
          }),
        );
        log(
          row.id,
          {
            start: startMs(row),
            durationMinutes: row.durationMinutes,
            type: row.type,
          },
          null,
          c.reason,
        );
      }
    }
    return { writes, events };
  }

  /**
   * Reverts every change of a plan that has not started yet, then marks the
   * plan undone. Throws 404 when the plan logged nothing and 409 when it was undone.
   */
  async undo(
    user: Pick<User, "id">,
    planId: string,
    now = new Date(),
  ): Promise<StewardUndo> {
    const [undone, events] = await Promise.all([
      this.prisma.sessionEvent.findFirst({
        where: {
          userId: user.id,
          newSnapshot: { path: ["undoes"], equals: planId },
        },
        select: { id: true },
      }),
      this.prisma.sessionEvent.findMany({
        where: {
          userId: user.id,
          eventType: SessionEventType.SYSTEM_MOVE,
          newSnapshot: { path: ["planId"], equals: planId },
        },
        orderBy: { id: "desc" },
      }),
    ]);
    if (undone) throw new ConflictException("Already undone");
    if (!events.length) throw new NotFoundException("Nothing to undo");
    const rows = await this.prisma.session.findMany({
      where: {
        id: { in: events.flatMap((e) => (e.sessionId ? [e.sessionId] : [])) },
        userId: user.id,
      },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const writes: Prisma.PrismaPromise<unknown>[] = [];
    let reverted = 0;
    for (const e of events) {
      const row = e.sessionId ? byId.get(e.sessionId) : undefined;
      if (!row || row.completedAt) continue;
      const old = e.oldSnapshot as {
        scheduledStartTime: string;
        durationMinutes: number;
        detached?: boolean;
      } | null;
      const put = e.newSnapshot as {
        scheduledStartTime?: string;
        durationMinutes?: number;
        deleted?: boolean;
        heir?: { id: string; startMs: number };
      } | null;
      // A sitting that began before now stays as it is; one that starts this minute still goes back.
      const started = old ? Date.parse(old.scheduledStartTime) : startMs(row);
      if (started < ms(now)) continue;
      // Only a row still where this plan put it is reverted; a later change to it stays.
      const still = put?.deleted
        ? row.deleted
        : !row.deleted &&
          startMs(row) === Date.parse(put?.scheduledStartTime ?? "") &&
          row.durationMinutes === put?.durationMinutes;
      if (!still) continue;
      writes.push(
        old
          ? this.prisma.session.updateMany({
              where: { id: row.id, userId: user.id },
              data: {
                deleted: false,
                scheduledStartTime: new Date(old.scheduledStartTime),
                durationMinutes: old.durationMinutes,
                proposedStartTime: new Date(old.scheduledStartTime),
                ...(old.detached !== undefined && { detached: old.detached }),
              },
            })
          : this.prisma.session.updateMany({
              where: { id: row.id, userId: user.id },
              data: { deleted: true },
            }),
      );
      const from = put?.heir ?? { id: row.id, startMs: startMs(row) };
      if (old && (put?.heir || !put?.deleted))
        writes.push(
          this.moveLinked(
            user.id,
            from.id,
            from.startMs,
            Date.parse(old.scheduledStartTime),
            row.id,
          ),
        );
      reverted++;
    }
    writes.push(
      this.prisma.sessionEvent.create({
        data: {
          userId: user.id,
          eventType: SessionEventType.SYSTEM_MOVE,
          newSnapshot: { undoes: planId },
        },
      }),
    );
    await this.prisma.$transaction(writes);
    return { planId, reverted };
  }

  /** zen: open tasks due when an event starts stay due when it starts, wherever it moved. */
  moveLinked(
    userId: string,
    id: string,
    fromMs: number,
    toMs: number,
    newId = id,
  ): Prisma.PrismaPromise<unknown> {
    return this.prisma.session.updateMany({
      where: {
        userId,
        prepForSessionId: id,
        deadline: iso(fromMs),
        deleted: false,
        completedAt: null,
      },
      data: { deadline: iso(toMs), prepForSessionId: newId },
    });
  }

  /** The learner's kind of a session. */
  async kindOf(userId: string, row: Kinded): Promise<TaskKind> {
    return kindFor(row, await this.parentTypes(userId, [row.prepForSessionId]));
  }

  /** Re-plans the listed tasks that still overlap fixed time, earliest deadline first. */
  async rescheduleAll(
    user: Pick<User, "id" | "timezone">,
    ids: string[],
    now = new Date(),
  ) {
    const rows = await this.prisma.session.findMany({
      where: {
        id: { in: ids },
        userId: user.id,
        deleted: false,
        deadline: { not: null },
        scheduledStartTime: { not: null },
      },
      orderBy: { deadline: "asc" },
    });
    const clashing: Session[] = [];
    for (const row of rows) {
      const from = row.scheduledStartTime as Date;
      const busy = await this.busy(user, from, iso(endMs(row)));
      if (busy.some((b) => startMs(row) < b.end && endMs(row) > b.start))
        clashing.push(row);
    }
    if (!clashing.length) return { rescheduled: [], failedSessionIds: [] };
    // A clashing task in progress is deferred as Later does; the rest are placed again.
    // shortcut: one running row is deferred; a second is reported failed. Upgrade if overlapping running tasks become common.
    const running = clashing.find((r) => startMs(r) <= ms(now));
    const opts = {
      open: clashing.filter((r) => r !== running).map((r) => r.id),
    };
    const res = await this.plan(
      user,
      now,
      running ? { ...opts, later: running.id } : opts,
    ).catch((err: unknown) => {
      // Later refuses a row bounded by its next step: it stays and is reported failed.
      if (running && err instanceof ConflictException)
        return this.plan(user, now, opts);
      throw err;
    });
    await this.commit(user, res);
    const rescheduled: { id: string; from: Date; to: Date }[] = [];
    const failedSessionIds: string[] = [];
    for (const row of clashing) {
      const from = row.scheduledStartTime as Date;
      const to = this.startOf(res, row.id);
      if (to && ms(to) !== ms(from)) rescheduled.push({ id: row.id, from, to });
      else failedSessionIds.push(row.id);
    }
    return { rescheduled, failedSessionIds };
  }

  /**
   * Teaches the placer from a move (a `Date` outcome) or a completion (`"DONE"`).
   * A failure leaves what it knew.
   */
  async learn(
    row: Kinded &
      Pick<
        Session,
        "id" | "type" | "durationMinutes" | "createdAt" | "deadline"
      >,
    user: Pick<User, "id" | "timezone">,
    oldStart: Date,
    outcome: Date | "DONE",
  ): Promise<void> {
    const newStart = outcome instanceof Date ? outcome : undefined;
    try {
      const res = await this.python.update({
        timezone: user.timezone,
        durationMinutes: row.durationMinutes,
        kind: await this.kindOf(user.id, row),
        oldStartMs: ms(oldStart),
        ...(newStart && { newStartMs: ms(newStart) }),
        signal: newStart ? "DRAG" : "DONE",
        arrivalMs: ms(row.createdAt),
        deadlineMs: ms(row.deadline ?? oldStart),
        learned: await this.loadLearned(user.id),
      });
      await this.saveLearned(user.id, res.learned);
    } catch (err) {
      this.logger.warn(
        `learn failed for ${user.id}: ${(err as Error).message}`,
      );
    }
  }

  /** Never throws: a lost analytics row must not undo the claim it follows. */
  private async recordKept(
    userId: string,
    row: Pick<Session, "id" | "type" | "durationMinutes">,
    start: Date,
  ): Promise<void> {
    try {
      await this.prisma.sessionEvent.create({
        data: keptEventData({
          sessionId: row.id,
          userId,
          start,
          durationMinutes: row.durationMinutes,
          type: row.type,
        }),
      });
      recordSessionEvent(SessionEventType.KEPT);
    } catch (err) {
      this.logger.warn(
        `kept event failed for ${userId}: ${(err as Error).message}`,
      );
    }
  }

  /** Settles the due proposals of every user that has any. Called by the cron, not by placement. */
  async settleDue(now: Date): Promise<void> {
    const users = await this.prisma.user.findMany({
      where: {
        sessions: {
          some: { deleted: false, proposedStartTime: { lte: now } },
        },
      },
      select: { id: true },
    });
    for (const user of users) await this.settleKept(user, now);
  }

  /**
   * A proposal whose start passed unmoved is recorded as kept, once: each is
   * claimed first. It teaches nothing, as a passed start says nothing was done.
   */
  private async settleKept(
    user: Pick<User, "id">,
    now: Date,
  ): Promise<void> {
    try {
      const due = await this.prisma.session.findMany({
        where: {
          userId: user.id,
          deleted: false,
          proposedStartTime: { lte: now },
        },
        orderBy: { proposedStartTime: "asc" },
        take: MAX_SETTLE,
      });
      for (const row of due) {
        const proposed = row.proposedStartTime as Date;
        const { count } = await this.prisma.session.updateMany({
          where: { id: row.id, proposedStartTime: proposed },
          data: { proposedStartTime: null },
        });
        if (count === 1 && row.scheduledStartTime?.getTime() === ms(proposed))
          await this.recordKept(user.id, row, proposed);
      }
    } catch (err) {
      this.logger.warn(
        `settle failed for ${user.id}: ${(err as Error).message}`,
      );
    }
  }

  /**
   * zen: a flexible sitting that ended undone before today is planned again
   * before its deadline. Repeats and rows the student moved today stay.
   */
  async replanMissed(
    user: Pick<User, "id" | "timezone">,
    now: Date,
  ): Promise<void> {
    const today = minutesToUtc(localDateStr(now, user.timezone), 0, user.timezone);
    const rows = await this.prisma.session.findMany({
      where: {
        userId: user.id,
        deleted: false,
        type: { in: ["TASK", "ASSIGNMENT"] },
        completedAt: null,
        seriesId: null,
        deadline: { gt: now },
        scheduledStartTime: { lt: today },
      },
    });
    const missed = rows
      .filter((r) => endMs(r) <= ms(today) && !(r.lastMovedAt && r.lastMovedAt >= today))
      .map((r) => r.id);
    if (missed.length)
      await this.commit(user, await this.plan(user, now, { missed }));
  }

  /** zen: how many sittings left behind on an earlier day the planner moved today. */
  async movedMissed(userId: string, today: Date): Promise<number> {
    const events = await this.prisma.sessionEvent.findMany({
      where: {
        userId,
        eventType: SessionEventType.SYSTEM_MOVE,
        createdAt: { gte: today },
      },
    });
    const left = events.filter((e) => {
      const old = e.oldSnapshot as { scheduledStartTime?: string } | null;
      return !!old?.scheduledStartTime && Date.parse(old.scheduledStartTime) < ms(today);
    });
    return new Set(left.map((e) => e.sessionId)).size;
  }

  /** Fixed busy time in `[from, to)`, with no padding: the planner prefers starts that keep a gap. Flexible rows never count. */
  async busy(
    user: Pick<User, "id" | "timezone">,
    from: Date,
    to: Date,
  ): Promise<Interval[]> {
    const rows = await this.prisma.session.findMany({
      where: {
        userId: user.id,
        deleted: false,
        deadline: null,
        type: { not: "HOLIDAY" },
        scheduledStartTime: { gte: iso(ms(from) - DAY_MS), lt: to },
      },
    });
    const out: Interval[] = [];
    for (const r of rows) {
      if (!r.scheduledStartTime || r.durationMinutes <= SLIVER_MINUTES)
        continue;
      const s = ms(r.scheduledStartTime);
      out.push({
        start: s,
        end: s + r.durationMinutes * MS_PER_MINUTE,
      });
    }
    return out.slice(0, MAX_FIXED);
  }

  /** Prep targets among `ids`, by id, with their session type. */
  private async parentTypes(
    userId: string,
    ids: (string | null | undefined)[],
  ): Promise<Map<string, Session["type"]>> {
    const want = ids.filter((id): id is string => !!id);
    if (!want.length) return new Map();
    const parents = await this.prisma.session.findMany({
      where: { userId, id: { in: want } },
      select: { id: true, type: true },
    });
    return new Map(parents.map((p) => [p.id, p.type]));
  }

  private async loadLearned(userId: string): Promise<Learned> {
    const row = await this.prisma.learnerState.findUnique({
      where: { userId },
    });
    return { a: row?.a ?? [], b: row?.b ?? [] };
  }

  private async saveLearned(userId: string, learned: Learned): Promise<void> {
    const data = { a: learned.a, b: learned.b };
    await this.prisma.learnerState.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
  }
}

/** A prep sitting takes its kind from the session it preps. */
const kindFor = (r: Kinded, parents: Map<string, Session["type"]>): TaskKind =>
  taskKindOf(
    r.title,
    r.type,
    r.prepForSessionId ? parents.get(r.prepForSessionId) : undefined,
  );

/** Sleep ends at 6:00; a half hour of it weighs as much as three late ones. */
const SLEEP_END_MIN = 6 * 60;
const SLEEP_WEIGHT = 3;

/** zen: half hours of `[start, start + minutes)` outside the day's hours, those of sleep weighted. */
function nightWeight(start: number, minutes: number, timezone: string): number {
  let out = 0;
  for (let t = start; t < start + minutes * MS_PER_MINUTE; t += SLOT_MINUTES * MS_PER_MINUTE) {
    const local = localMinutesOfDay(iso(t), timezone);
    if (!inDay([Math.floor(local / SLOT_MINUTES)])) out += local < SLEEP_END_MIN ? SLEEP_WEIGHT : 1;
  }
  return out;
}
