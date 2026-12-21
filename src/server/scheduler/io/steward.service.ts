import { Logger } from "../../nest";
import type { User } from "../../generated/prisma";
import { minutesToUtc } from "../../common/utils";
import { NotificationsService } from "../../notifications/notifications.service";
import { NotificationEvent } from "../../notifications/types";
import { runCronJob } from "@/server/observability";
import { PrismaService } from "../../prisma/prisma.service";
import { SchedulerService } from "../scheduler.service";
import { isPushDue, morningCopy } from "../steward";
import { addDaysStr, localDateStr } from "../time";

/**
 * The steward's timed pass at the student's local time: the 07:00 morning push.
 * It is safe to repeat.
 */
export class StewardService {
  private readonly logger = new Logger(StewardService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly scheduler: SchedulerService,
    private readonly notifications: NotificationsService,
  ) {}

  async handleCron(): Promise<void> {
    await runCronJob("steward", () => this.tick(new Date()));
  }

  /** Sends the push that is due for each student with open flexible work. */
  async tick(now: Date): Promise<void> {
    const users = await this.prisma.user.findMany({
      where: {
        sessions: {
          some: {
            deleted: false,
            type: { in: ["TASK", "ASSIGNMENT"] },
            deadline: { not: null },
            completedAt: null,
          },
        },
      },
      select: { id: true, timezone: true, lang: true },
    });
    for (const user of users) {
      try {
        if (isPushDue(now, user.timezone)) await this.morningPush(user, now);
      } catch (err) {
        this.logger.warn(
          `steward pass failed for ${user.id}: ${(err as Error).message}`,
        );
      }
    }
  }

  /** One push a day, and none on a day with nothing planned. */
  private async morningPush(
    user: Pick<User, "id" | "timezone" | "lang">,
    now: Date,
  ) {
    const today = localDateStr(now, user.timezone);
    const dayStart = minutesToUtc(today, 0, user.timezone);
    const dayEnd = minutesToUtc(addDaysStr(today, 1), 0, user.timezone);
    const sent = await this.prisma.notification.count({
      where: {
        userId: user.id,
        eventName: "steward.morning",
        sentAt: { gte: dayStart },
      },
    });
    if (sent) return;
    const count = await this.prisma.session.count({
      where: {
        userId: user.id,
        deleted: false,
        type: { in: ["TASK", "ASSIGNMENT", "EXAM", "LECTURE"] },
        scheduledStartTime: { gte: dayStart, lt: dayEnd },
      },
    });
    if (count) await this.raise(user.id, "steward.morning", morningCopy(count));
  }

  private async raise(
    userId: string,
    eventName: "steward.morning",
    copy: { title: string; body: string },
  ) {
    const row = await this.notifications.create(userId, {
      eventName,
      title: copy.title,
      content: copy.body,
      sessionId: null,
      eventEndsAt: null,
      materializeSession: false,
      planId: null,
    });
    this.notifications.notify(NotificationEvent.NEW_SESSION, row);
  }
}
