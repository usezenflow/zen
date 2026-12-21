import type { NotificationEventName } from "@/shared";
import type { Notification, SessionType } from "../generated/prisma";

export enum NotificationEvent {
  NEW_SESSION = "session.new",
}

/** What callers pass to {@link NotificationsService.create}. */
export interface CreateNotificationInput {
  title: string;
  /** Stable slug (`assignment.created`, `lecture.removed`, ...). Required so no row is mis-tagged. */
  eventName: NotificationEventName;
  sessionId: string | null;
  content: string;
  /** Fixed end instant of the session behind the row, or null. */
  eventEndsAt: Date | null;
  /** Whether `create` may synthesize a calendar session when `sessionId` is null. Defaults to true. */
  materializeSession?: boolean;
  /** The steward plan this row can undo, or null. */
  planId?: string | null;
}

/** A notification row loaded with the linked session's type. */
export type NotificationRow = Notification & {
  session?: { type: SessionType } | null;
};
