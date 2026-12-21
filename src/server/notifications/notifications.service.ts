import { Logger, NotFoundException } from "../nest";
import {
  notificationCategory,
  type NotificationDto,
  type NotificationsListResponse,
} from "@/shared";
import {
  Prisma,
  type Notification,
  type SessionSource,
  type SessionType,
  type User,
} from "../generated/prisma";
import { PrismaService } from "../prisma/prisma.service";
import { ListNotificationsDto } from "./dto/list-notifications.dto";
import { localizeNotification } from "./localize-notification";
import {
  NotificationEvent,
  type CreateNotificationInput,
  type NotificationRow,
} from "./types";


const WITH_SESSION_TYPE = { session: { select: { type: true } } } as const;

/** Row → wire shape: instants become ISO-8601 strings, absences become `null`. */
export function toNotificationDto(row: NotificationRow): NotificationDto {
  return {
    id: row.id,
    eventName: row.eventName,
    title: row.title,
    content: row.content,
    sentAt: row.sentAt.toISOString(),
    readAt: row.readAt ? row.readAt.toISOString() : null,
    actionTakenAt: row.actionTakenAt ? row.actionTakenAt.toISOString() : null,
    eventEndsAt: row.eventEndsAt ? row.eventEndsAt.toISOString() : null,
    sessionId: row.sessionId,
    planId: row.actionTakenAt ? null : row.planId,
    sessionType: row.session?.type ?? null,
    conflictSessionIds: row.conflictSessionIds ?? [],
  };
}

/** Session type, source and default length for the session an inbox row materializes. */
function sessionDefaults(eventName: string): {
  type: SessionType;
  source: SessionSource;
  durationMinutes: number;
} {
  switch (notificationCategory(eventName)) {
    case "EXAM":
      return { type: "EXAM", source: "PORTAL", durationMinutes: 120 };
    case "LECTURE":
      return { type: "LECTURE", source: "PORTAL", durationMinutes: 90 };
    case "ASSIGNMENT":
      return { type: "ASSIGNMENT", source: "LMS", durationMinutes: 90 };
    default:
      return { type: "TASK", source: "LMS", durationMinutes: 90 };
  }
}

/** JSON turns the row's `Date`s into strings; turn them back. */
function reviveNotification(raw: Record<string, unknown>): Notification {
  const row = { ...raw };
  for (const f of ["sentAt", "readAt", "actionTakenAt", "eventEndsAt"]) {
    if (typeof row[f] === "string") row[f] = new Date(row[f]);
  }
  return row as unknown as Notification;
}

/**
 * The student's inbox: rows, read and acknowledge state, the SSE stream and
 * push fan-out. Rows come from ingestion (`sync.service`, `sync-conflicts`) and
 * prep; `create` and `raiseConflict` write them.
 */
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  /** What the SSE stream carried: each raised row (the app shows it as a local notification and refreshes the inbox), the profile and sync steps. */
  static listeners = new Set<(event: string, payload: unknown) => void>();

  /** Tells every listener; a failing one never fails the caller. */
  static emit(event: string, payload: unknown): void {
    for (const l of NotificationsService.listeners) {
      try { l(event, payload); } catch (err) { console.warn(`notification listener failed: ${(err as Error).message}`); }
    }
  }

  constructor(private readonly prisma: PrismaService) {}

  /** Announces a freshly created row. Never fails the caller, whose row is already stored. */
  notify(event: string, payload: Notification): void {
    NotificationsService.emit(event, payload);
  }

  /** Writes a row. Unless `materializeSession` is false, it also creates the calendar session it points at. */
  async create(
    userId: string,
    dto: CreateNotificationInput,
    tx?: Prisma.TransactionClient,
  ): Promise<NotificationRow> {
    const db = tx ?? this.prisma;
    const recipient = await db.user?.findUnique({
      where: { id: userId },
      select: { lang: true },
    });
    const { materializeSession, ...fields } = dto;
    let { sessionId, eventEndsAt } = dto;

    if (!sessionId && materializeSession !== false && db?.session) {
      try {
        const { type, source, durationMinutes } = sessionDefaults(
          dto.eventName,
        );
        const duration = durationMinutes * 60_000;
        const start = eventEndsAt
          ? new Date(eventEndsAt.getTime() - duration)
          : tomorrowAt9();
        eventEndsAt ??= new Date(start.getTime() + duration);
        const roomMatch = (dto.title + " " + dto.content).match(
          /(?:Room|Phòng)\s+([A-Za-z0-9-]+)/i,
        );
        const session = await db.session.create({
          data: {
            userId,
            title: dto.title
              .replace(/^New (assignment|exam): /i, "")
              .replace(/^Updated: /i, "")
              .trim(),
            type,
            source,
            location: roomMatch ? roomMatch[0] : null,
            durationMinutes,
            scheduledStartTime: start,
            deadline: type === "LECTURE" ? null : eventEndsAt,
            note: dto.content,
          },
        });
        sessionId = session.id;
      } catch (err) {
        this.logger.warn(
          `auto session creation failed: ${(err as Error).message}`,
        );
      }
    }

    const row = await db.notification.create({
      data: { ...fields, sessionId, eventEndsAt, userId },
      include: WITH_SESSION_TYPE,
    });
    return localizeNotification(row, recipient?.lang);
  }

  /** A `sync_conflict.*` row. Points at the caller's conflicting tasks; never materializes a session. */
  async raiseConflict(
    userId: string,
    dto: {
      /** Always `"sync_conflict.<category>"`. */
      eventName: string;
      title: string;
      content: string;
      conflictSessionIds: string[];
    },
  ): Promise<NotificationRow> {
    const recipient = await this.prisma.user?.findUnique({
      where: { id: userId },
      select: { lang: true },
    });
    const row = await this.prisma.notification.create({
      data: {
        userId,
        eventName: dto.eventName,
        title: dto.title,
        content: dto.content,
        conflictSessionIds: dto.conflictSessionIds,
        sessionId: null,
        eventEndsAt: null,
      },
      include: WITH_SESSION_TYPE,
    });
    return localizeNotification(row, recipient?.lang);
  }

  /** The caller's own `sync_conflict.*` row, or 404. */
  async findConflict(user: User, id: string): Promise<Notification> {
    const row = await this.prisma.notification.findFirst({
      where: {
        id,
        userId: user.id,
        eventName: { startsWith: "sync_conflict." },
      },
      include: WITH_SESSION_TYPE,
    });
    if (!row) {
      throw new NotFoundException(`Cannot find conflict notification ${id}`);
    }
    return row;
  }

  /** Hard-deletes the caller's row. Another student's row is a 404, not a 403. */
  async remove(user: User, id: string): Promise<{ id: string }> {
    try {
      await this.prisma.notification.delete({
        where: { id, userId: user.id },
      });
      return { id };
    } catch (error) {
      if (this.isRecordNotFound(error)) {
        throw new NotFoundException(`Cannot find notification with id ${id}`);
      }
      throw error;
    }
  }

  /**
   * One page of the inbox, newest first by `sentAt` alone, so marking rows
   * read never reshuffles the page. `unreadCount` covers the whole inbox.
   */
  async list(
    user: User,
    dto: ListNotificationsDto,
  ): Promise<NotificationsListResponse> {
    const [rows, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { sentAt: "desc" },
        take: dto.limit ?? 20,
        skip: dto.offset ?? 0,
        include: WITH_SESSION_TYPE,
      }),
      this.prisma.notification.count({
        where: { userId: user.id, readAt: null },
      }),
    ]);
    return {
      notifications: rows.map((row) =>
        toNotificationDto(localizeNotification(row, user.lang)),
      ),
      unreadCount,
    };
  }

  /** Stamps `readAt`. Idempotent. */
  markRead(user: User, id: string): Promise<NotificationDto> {
    return this.stamp(user, id, "readAt");
  }

  /** Stamps `actionTakenAt`. Distinct from read: seeing a row is not acting on it. */
  markActionTaken(user: User, id: string): Promise<NotificationDto> {
    return this.stamp(user, id, "actionTakenAt");
  }

  /** Stamps one column, keeping the first instant on a repeat call. */
  private async stamp(
    user: User,
    id: string,
    column: "readAt" | "actionTakenAt",
  ): Promise<NotificationDto> {
    try {
      const row = await this.prisma.notification.update({
        where: { id, userId: user.id, [column]: null },
        data: { [column]: new Date() },
        include: WITH_SESSION_TYPE,
      });
      return toNotificationDto(localizeNotification(row, user.lang));
    } catch (error) {
      if (!this.isRecordNotFound(error)) throw error;
      // Already stamped, or not this user's: a read tells them apart.
      const existing = await this.prisma.notification.findFirst({
        where: { id, userId: user.id },
        include: WITH_SESSION_TYPE,
      });
      if (!existing) {
        throw new NotFoundException(`Cannot find notification with id ${id}`);
      }
      return toNotificationDto(localizeNotification(existing, user.lang));
    }
  }

  private isRecordNotFound(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    );
  }
}

/** Tomorrow at 09:00 local time: where a materialized session with no fixed end starts. */
function tomorrowAt9(): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d;
}
