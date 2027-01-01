import { breathe } from "../common/utils";
import { Logger } from "../nest";
import { prepDue } from "@/shared";
import {
  Prisma,
  type Session,
  type SessionSource,
  type SessionType,
} from "../generated/prisma";
import { NotificationsService } from "../notifications/notifications.service";
import { NotificationEvent } from "../notifications/types";
import { PrismaService } from "../prisma/prisma.service";
import {
  PREP_QUEUE,
  QueueService,
  assignmentJobId,
  prepJobId,
  replanJobId,
} from "../queue/queue";
import { MS_PER_MINUTE } from "../scheduler/time";
import { insertFixedSession } from "../sessions/fixed-session-writer";
import { SyncDigest, digestNotifications } from "./core/sync-digest";
import type {
  IngestedSessionType,
  ParsedBlock,
  ParsedLmsItem,
  ParsedPortalItem,
} from "./core/types";
import { SyncConflictsService } from "./sync-conflicts.service";

export type Source = Extract<SessionSource, "LMS" | "PORTAL">;

/** The window one complete walk covers: its item types, its dates, and the sections or courses it fetched. */
export interface WriteWindow {
  from: Date;
  to: Date;
  types: readonly IngestedSessionType[];
}

/**
 * Writes ingested sessions for one student: upserts fixed blocks, enqueues
 * assignment preps, retires dropped rows, and flushes digest notifications
 * and clash checks. Shared by `SyncService` and `OccurrenceFanoutService`.
 */
export class SessionWriterService {
  private readonly logger = new Logger(SessionWriterService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly conflicts: SyncConflictsService,
    private readonly queues: QueueService,
  ) {}

  async upsertAll(
    userId: string,
    source: Source,
    blocks: readonly ParsedBlock[],
    digest: SyncDigest,
  ): Promise<void> {
    for (const block of blocks) {
      await breathe();
      try {
        if (block.type === "TASK")
          await this.upsertTask(userId, block as ParsedLmsItem, digest);
        else await this.upsertFixed(userId, source, block, digest);
      } catch (err) {
        this.logger.warn(
          `${block.externalKey} not written: ${(err as Error).message}`,
        );
      }
    }
  }

  /** Soft-delete ingested sessions of `window.types` in the window that a complete walk of `ids` no longer lists, with their preps and plans. */
  async retire(
    userId: string,
    source: Source,
    ids: readonly (string | number)[],
    window: WriteWindow,
    seen: readonly ParsedBlock[],
    digest: SyncDigest,
  ): Promise<void> {
    const keys = new Set(seen.map((b) => b.externalKey));
    const inWindow = { gte: window.from, lte: window.to };
    const rows = await this.prisma.session.findMany({
      where: {
        userId,
        source,
        type: { in: [...window.types] },
        externalKey: { not: null },
        deleted: false,
        ...(source === "LMS"
          ? { lmsCourseId: { in: ids as number[] } }
          : { scheduleStudyUnitId: { in: ids as string[] } }),
        OR: [
          {
            scheduledStartTime: inWindow,
            NOT: { type: "ASSIGNMENT", planGroupId: { not: null } },
          },
          { scheduledStartTime: null, deadline: inWindow },
          {
            type: "ASSIGNMENT",
            planGroupId: { not: null },
            deadline: inWindow,
          },
        ],
      },
      select: {
        id: true,
        externalKey: true,
        title: true,
        type: true,
        planGroupId: true,
      },
    });
    const gone = rows.filter((r) => r.externalKey && !keys.has(r.externalKey));
    await this.softDeleteSessions(userId, source, gone, digest);
  }

  /** Queue a prep plan for each future exam that has none, soonest first: a run cut short has planned the nearest. A repeat is the same job id. */
  async queueExamPreps(userId: string, now: Date): Promise<void> {
    const exams = await this.prisma.session.findMany({
      where: {
        userId,
        type: "EXAM",
        deleted: false,
        scheduledStartTime: { gt: now },
        prepSessions: { none: {} },
      },
      orderBy: { scheduledStartTime: "asc" },
      select: { id: true },
    });
    for (const { id } of exams) {
      await this.queues.remove(PREP_QUEUE, prepJobId(id));
      await this.queues.enqueueBestEffort(
        PREP_QUEUE,
        { userId, parentSessionId: id },
        { jobId: prepJobId(id) },
      );
    }
    await this.queueStalePreps(userId, now);
  }

  /** zen: an exam moved by hand, or whose replan job was lost, still has open sittings due for its old start, or study of the student's own after its new one. They are planned again. */
  private async queueStalePreps(userId: string, now: Date): Promise<void> {
    const preps = await this.prisma.session.findMany({
      where: {
        userId,
        deleted: false,
        detached: false,
        completedAt: null,
        scheduledStartTime: { gt: now },
        prepForSession: {
          type: "EXAM",
          deleted: false,
          scheduledStartTime: { gt: now },
        },
      },
      include: { prepForSession: true },
    });
    for (const row of preps as (Session & { prepForSession: Session })[]) {
      const { deadline, prepForSession: exam } = row;
      const start = exam.scheduledStartTime as Date;
      const ends = (row.scheduledStartTime as Date).getTime() + row.durationMinutes * MS_PER_MINUTE;
      if (row.source === "USER" && ends <= start.getTime()) continue;
      // Prep is due 12 h before the exam, or 2 h when it was planned on the last day.
      const dues = [new Date(0), start].map((at) => prepDue(start, at).getTime());
      // Up to 27.1.14 the planner saw 30 days: prep for an exam further off was put ahead of its own first day.
      const early = !!row.notBefore && (row.scheduledStartTime as Date) < row.notBefore;
      if (row.source === "AUTO" && !early && deadline && dues.includes(deadline.getTime())) continue;
      await this.queues.enqueueBestEffort(
        PREP_QUEUE,
        { userId, parentSessionId: exam.id, replan: true },
        { jobId: replanJobId(exam.id, start) },
      );
    }
  }

  /** One notice per item type the run touched, then one clash check per (source, type) written. Best effort. */
  async flush(userId: string, digest: SyncDigest, now: Date): Promise<void> {
    const checks = digest.conflictChecks();
    try {
      for (const dto of digestNotifications(digest.drain(), now))
        await this.raise(userId, dto);
      await this.runConflictChecks(userId, checks, digest.startedAt);
    } catch (err) {
      this.logger.warn(`notify failed: ${(err as Error).message}`);
    }
  }

  /** Drains digest and runs clash checks without sending sync-summary notifications. Best effort. */
  async flushConflictsOnly(userId: string, digest: SyncDigest): Promise<void> {
    const checks = digest.conflictChecks();
    digest.drain();
    try {
      await this.runConflictChecks(userId, checks, digest.startedAt);
    } catch (err) {
      this.logger.warn(`conflict check failed: ${(err as Error).message}`);
    }
  }

  private async runConflictChecks(
    userId: string,
    checks: ReturnType<SyncDigest["conflictChecks"]>,
    since: Date,
  ): Promise<void> {
    for (const { source, type } of checks) {
      await this.conflicts.detectAndNotify({
        userId,
        source,
        type,
        since,
      });
    }
  }

  async raise(
    userId: string,
    dto: Parameters<NotificationsService["create"]>[1],
  ): Promise<void> {
    const row = await this.notifications.create(userId, dto);
    this.notifications.notify(NotificationEvent.NEW_SESSION, row);
  }

  async softDeleteSessions(
    userId: string,
    source: Source,
    gone: readonly {
      id: string;
      title: string;
      type: string;
      planGroupId: string | null;
    }[],
    digest: SyncDigest,
  ): Promise<void> {
    if (gone.length === 0) return;
    const ids = gone.map((r) => r.id);
    const groups = gone.flatMap((r) => (r.planGroupId ? [r.planGroupId] : []));
    // zen: the key is freed, so an item the campus lists again comes back; one the student deleted keeps its key and stays gone.
    await this.prisma.session.updateMany({
      where: { id: { in: ids } },
      data: { deleted: true, externalKey: null },
    });
    // A cancelled plan goes whole; a prep the student moved is theirs now.
    await this.prisma.session.updateMany({
      where: { userId, planGroupId: { in: groups }, deleted: false },
      data: { deleted: true },
    });
    await this.prisma.session.updateMany({
      where: {
        userId,
        source: "AUTO",
        deleted: false,
        lastMovedAt: null,
        prepForSessionId: { in: ids },
      },
      data: { deleted: true },
    });
    for (const r of gone) {
      digest.add(
        {
          type: r.type as IngestedSessionType,
          kind: "removed",
          sessionId: null,
          title: r.title,
          startsAt: null,
          endsAt: null,
        },
        source,
      );
    }
  }

  /** A lecture, exam or quiz: written on first sight, followed on change, left alone when the student moved or deleted it. */
  private async upsertFixed(
    userId: string,
    source: Source,
    block: ParsedBlock,
    digest: SyncDigest,
  ): Promise<void> {
    const row = await this.prisma.session.findUnique({
      where: { userId_externalKey: { userId, externalKey: block.externalKey } },
    });
    if (row?.deleted) return;
    if (!row) return this.createFixed(userId, source, block, digest);
    // A student's edited room stands until upstream moves the room.
    const roomMoved =
      source === "PORTAL" && row.upstreamLocation !== block.location;
    const changed =
      row.title !== block.title ||
      row.note !== block.note ||
      (roomMoved && row.location !== block.location) ||
      row.durationMinutes !== block.durationMinutes ||
      row.scheduledStartTime?.getTime() !== block.scheduledStartTime.getTime();
    if (row.lastMovedAt || (!changed && !roomMoved)) return;
    await this.prisma.session.update({
      where: { id: row.id },
      data: {
        title: block.title,
        note: block.note,
        ...(roomMoved && {
          location: block.location,
          upstreamLocation: block.location,
        }),
        durationMinutes: block.durationMinutes,
        scheduledStartTime: block.scheduledStartTime,
      },
    });
    if (changed) digest.add(digestItem(block, "updated", row.id), source);
    if (
      row.type === "EXAM" &&
      row.scheduledStartTime?.getTime() !== block.scheduledStartTime.getTime()
    ) {
      const jobId = replanJobId(block.externalKey, block.scheduledStartTime);
      await this.queues.remove(PREP_QUEUE, jobId);
      await this.queues.enqueueBestEffort(
        PREP_QUEUE,
        { userId, parentSessionId: row.id, replan: true },
        { jobId },
      );
    }
  }

  private async createFixed(
    userId: string,
    source: Source,
    block: ParsedBlock,
    digest: SyncDigest,
  ): Promise<void> {
    try {
      const created = await this.prisma.$transaction((tx) =>
        insertFixedSession(tx, {
          userId,
          type: block.type as Exclude<SessionType, "TASK">,
          source,
          title: block.title,
          note: block.note,
          location: block.location,
          upstreamLocation: source === "PORTAL" ? block.location : null,
          durationMinutes: block.durationMinutes,
          scheduledStartTime: block.scheduledStartTime,
          externalKey: block.externalKey,
          scheduleStudyUnitId: (block as Partial<ParsedPortalItem>)
            .scheduleStudyUnitId,
          lmsCourseId:
            (block as Partial<ParsedLmsItem>).lmsCourse?.lmsCourseId ?? null,
        }),
      );
      digest.add(digestItem(block, "created", created.id), source);
    } catch (err) {
      // A concurrent run wrote it first.
      const raced =
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002";
      if (!raced) throw err;
    }
  }

  /** An LMS assignment: the prep planner creates its plan. A moved deadline is a replan; only the note is written here. */
  private async upsertTask(
    userId: string,
    item: ParsedLmsItem,
    digest: SyncDigest,
  ): Promise<void> {
    const row = await this.prisma.session.findUnique({
      where: { userId_externalKey: { userId, externalKey: item.externalKey } },
    });
    // zen: one already handed in is never planned; the campus connector ticks its sittings off.
    if (row?.deleted || item.submitted) return;
    const deadline = item.scheduledStartTime;
    const assignment = {
      externalKey: item.externalKey,
      title: item.title,
      note: item.note,
      location: item.location,
      deadline: deadline.toISOString(),
      lmsCourseId: item.lmsCourse?.lmsCourseId ?? null,
    };
    if (!row) {
      const jobId = assignmentJobId(item.externalKey);
      // A failed job is kept under its id, which would make a re-enqueue a no-op.
      await this.queues.remove(PREP_QUEUE, jobId);
      await this.queues.enqueueBestEffort(
        PREP_QUEUE,
        { userId, assignment },
        { jobId },
      );
      // The prep job writes the rows, so the notice has no session to open yet.
      digest.add(
        {
          type: item.type,
          kind: "created",
          sessionId: null,
          title: item.title,
          startsAt: deadline,
          endsAt: deadline,
        },
        "LMS",
      );
      return;
    }
    // A legacy fixed row has no deadline and keeps its shape.
    if (!row.deadline || row.lastMovedAt) return;
    const moved = row.deadline.getTime() !== deadline.getTime();
    if (row.note === item.note && !moved) return;
    await this.prisma.session.updateMany({
      where: {
        userId,
        ...(row.planGroupId
          ? { planGroupId: row.planGroupId }
          : { id: row.id }),
      },
      data: { note: item.note },
    });
    if (moved) {
      const jobId = replanJobId(item.externalKey, deadline);
      await this.queues.remove(PREP_QUEUE, jobId);
      await this.queues.enqueueBestEffort(
        PREP_QUEUE,
        {
          userId,
          assignment: {
            ...assignment,
            note: null,
            location: null,
            lmsCourseId: null,
            replan: true,
          },
        },
        { jobId },
      );
    }
    digest.add(digestItem(item, "updated", row.id), "LMS");
  }
}

function digestItem(
  block: ParsedBlock,
  kind: "created" | "updated",
  sessionId: string,
) {
  return {
    type: block.type,
    kind,
    sessionId,
    title: block.title,
    startsAt: block.scheduledStartTime,
    endsAt: new Date(
      block.scheduledStartTime.getTime() + block.durationMinutes * 60_000,
    ),
  };
}
