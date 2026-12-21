import { NotificationsService } from "../../notifications/notifications.service";
import { NotificationEvent } from "../../notifications/types";
import {
  CONFLICT_KINDS,
  clashNotice,
} from "../../ingestion/sync-conflicts.service";
import { type Job, QueueService, SYNC_CONFLICT_QUEUE } from "../../queue/queue";
import type { SyncConflictJobData } from "../../queue/types";
import { PrismaService } from "../../prisma/prisma.service";
import { SchedulerService } from "../scheduler.service";


/**
 * Consumer of the `sync-conflict` queue: reschedules the plans a sync clashed
 * with, then raises "Moved N plans" and "N plans clash". Errors propagate so the
 * job retries and dead-letters like the other queues.
 */
export class SyncConflictProcessor {
  constructor(
    workers: QueueService,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly scheduler: SchedulerService,
  ) {
    workers.register(SYNC_CONFLICT_QUEUE, (job) => this.process(job));
  }

  async process(job: Job<SyncConflictJobData>): Promise<void> {
    const { userId, type, sessionIds, nowIso } = job.data;
    let open = sessionIds;
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (user) {
      const moved = await this.scheduler.rescheduleAll(
        user,
        sessionIds,
        new Date(nowIso),
      );
      open = moved.failedSessionIds;
      if (moved.rescheduled.length > 0) {
        const n = moved.rescheduled.length;
        await this.raise(userId, {
          eventName: `sync_moved.${type.toLowerCase()}`,
          title: `Moved ${n} ${n === 1 ? "plan" : "plans"} for ${CONFLICT_KINDS[type].label}`,
          content: "Open your calendar.",
          conflictSessionIds: moved.rescheduled.map((r) => r.id),
        });
      }
    }
    if (open.length > 0) {
      await this.raise(userId, clashNotice(type, open));
    }
  }

  private async raise(
    userId: string,
    dto: Parameters<NotificationsService["raiseConflict"]>[1],
  ): Promise<void> {
    const row = await this.notifications.raiseConflict(userId, dto);
    this.notifications.notify(NotificationEvent.NEW_SESSION, row);
  }
}
