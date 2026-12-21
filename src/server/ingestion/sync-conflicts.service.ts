import type { SessionSource } from "../generated/prisma";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";
import { NotificationEvent } from "../notifications/types";
import { findConflictingTaskIds } from "../scheduler/sync-conflicts";
import { DAY_MS } from "../scheduler/time";
import { QueueService } from "../queue/queue";
import { idempotencyKey } from "../queue/queue";
import { SYNC_CONFLICT_QUEUE } from "../queue/queue";
import type { IngestedSessionType } from "./core/types";

/** Block types whose sync may clash with the student's plans. */
export type ConflictSessionType = IngestedSessionType | "DND";

/** Sync-conflict copy per synced block type (timetable / exam / LMS / phone calendar). */
export const CONFLICT_KINDS: Record<ConflictSessionType, { label: string }> = {
  LECTURE: { label: "your timetable" },
  EXAM: { label: "your exams" },
  ASSIGNMENT: { label: "LMS deadlines" },
  TASK: { label: "LMS deadlines" },
  DND: { label: "your phone calendar" },
};

/** How far ahead of a sync a conflict is worth telling the user about. */
const CONFLICT_HORIZON_MS = 60 * DAY_MS;

/** The "N plans clash" notice for plans that overlap a sync's blocks. */
export function clashNotice(type: ConflictSessionType, ids: string[]) {
  return {
    eventName: `sync_conflict.${type.toLowerCase()}`,
    title: `${ids.length} ${ids.length === 1 ? "plan clashes" : "plans clash"} with ${CONFLICT_KINDS[type].label}`,
    content: "Reschedule them now?",
    conflictSessionIds: ids,
  };
}

/**
 * After a watcher run puts fixed blocks on the calendar, finds how many of THEIR
 * OWN scheduled tasks now overlap them and enqueues one `sync-conflict` job. The
 * scheduler worker reschedules them and raises the notices. One job per source
 * type (timetable / exam / LMS). No-op when nothing conflicts; deduped while an
 * identical un-acted notification is open. If the enqueue fails, the clash
 * notice is raised here so the user is still told.
 * "Reschedule them all" is `POST /notifications/:id/reschedule-conflicts`.
 */
export class SyncConflictsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly queues: QueueService,
  ) {}

  /**
   * @param since  the sync's start — only blocks written/updated at or after it
   *               are considered "just synced".
   * @returns the number of conflicting tasks reported (0 = nothing raised).
   */
  async detectAndNotify(args: {
    userId: string;
    source: SessionSource;
    type: ConflictSessionType;
    since: Date;
    now?: Date;
  }): Promise<number> {
    const { userId, source, type, since } = args;
    const now = args.now ?? new Date();
    const eventName = `sync_conflict.${type.toLowerCase()}`;

    const fixedRows = await this.prisma.session.findMany({
      where: {
        userId,
        source,
        type,
        deleted: false,
        updatedAt: { gte: since },
        scheduledStartTime: {
          gte: now,
          lte: new Date(now.getTime() + CONFLICT_HORIZON_MS),
        },
      },
      select: { scheduledStartTime: true, durationMinutes: true },
    });
    const fixed = fixedRows
      .filter((r) => r.scheduledStartTime)
      .map((r) => ({
        start: (r.scheduledStartTime as Date).getTime(),
        end:
          (r.scheduledStartTime as Date).getTime() + r.durationMinutes * 60_000,
      }));
    if (fixed.length === 0) return 0;

    const lo = Math.min(...fixed.map((f) => f.start)) - DAY_MS;
    const hi = Math.max(...fixed.map((f) => f.end));
    const tasks = await this.prisma.session.findMany({
      where: {
        userId,
        type: "TASK",
        source: "USER",
        deleted: false,
        scheduledStartTime: { gte: new Date(lo), lte: new Date(hi) },
      },
      select: { id: true, scheduledStartTime: true, durationMinutes: true },
    });
    const ids = findConflictingTaskIds(
      fixed,
      tasks
        .filter((t) => t.scheduledStartTime)
        .map((t) => ({
          id: t.id,
          startMs: (t.scheduledStartTime as Date).getTime(),
          durationMinutes: t.durationMinutes,
        })),
    );
    if (ids.length === 0) return 0;

    // Dedupe: an identical, still-open notification already covers this set.
    const open = await this.prisma.notification.findMany({
      where: { userId, eventName, actionTakenAt: null },
      select: { conflictSessionIds: true },
    });
    const key = ids.join(",");
    if (open.some((n) => [...n.conflictSessionIds].sort().join(",") === key)) {
      return 0;
    }

    const jobId = idempotencyKey("sync-conflict", userId, source, type, key);
    // A failed job under this id would make the enqueue a no-op forever.
    await this.queues.remove(SYNC_CONFLICT_QUEUE, jobId);
    const job = await this.queues.enqueueBestEffort(
      SYNC_CONFLICT_QUEUE,
      { userId, type, source, sessionIds: ids, nowIso: now.toISOString() },
      { jobId },
    );
    if (!job) {
      const dto = clashNotice(type, ids);
      const row = await this.notifications.raiseConflict(userId, dto);
      this.notifications.notify(NotificationEvent.NEW_SESSION, row);
    }
    return ids.length;
  }
}
