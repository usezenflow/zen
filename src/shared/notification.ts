import type { SessionType } from "./task";

/**
 * Notifications raised by the DLU ingestion watchers.
 *
 * An ingested item lands on the calendar *and* raises a notification. The
 * notification's call to action is "create prep / revision / reminder tasks
 * around this", not "confirm that this item is real" — the item already exists
 * upstream, so there is nothing for the student to accept or reject.
 *
 * Only what crosses the wire lives here. Watcher run state — job rows, per
 * request status, parse counts — is a backend-internal diagnostic and is
 * deliberately absent; the one thing callers can see about a run is the
 * `lastSyncedAt` / `lastSyncStatus` pair on `IntegrationStatus`.
 *
 * As everywhere else in this package, instants cross the wire as **ISO-8601
 * strings**, never `Date`s, and "absent" is an explicit `| null` rather than an
 * optional property.
 */

/**
 * Machine-readable classification of what a notification reports.
 * Derived from {@link NotificationDto.eventName} by {@link notificationEventKind}
 * rather than stored separately, so there is exactly one field to keep in sync.
 */
export type NotificationEventKind =
  | "CREATED"
  | "UPDATED"
  | "REMOVED"
  | "COMPLETED"
  | "CONFLICT"
  | "READY";

/**
 * What a notification is about: which inbox section/icon it takes, and which
 * calendar session type it tracks. `timetable.*` rows count as `LECTURE`.
 */
export type NotificationCategory =
  | "ASSIGNMENT"
  | "EXAM"
  | "LECTURE"
  | "PLAN";

/**
 * Every `eventName` the backend writes, with its kind and category. A new name
 * is a compile error here until it is classified, so reading a row never throws.
 */
export const NOTIFICATION_EVENTS = {
  "assignment.created": { kind: "CREATED", category: "ASSIGNMENT" },
  "assignment.group_created": { kind: "CREATED", category: "ASSIGNMENT" },
  "assignment.group_updated": { kind: "UPDATED", category: "ASSIGNMENT" },
  "assignment.group_removed": { kind: "REMOVED", category: "ASSIGNMENT" },
  "exam.created": { kind: "CREATED", category: "EXAM" },
  "exam.group_created": { kind: "CREATED", category: "EXAM" },
  "exam.group_updated": { kind: "UPDATED", category: "EXAM" },
  "exam.group_removed": { kind: "REMOVED", category: "EXAM" },
  "lecture.created": { kind: "CREATED", category: "LECTURE" },
  "lecture.updated": { kind: "UPDATED", category: "LECTURE" },
  "lecture.removed": { kind: "REMOVED", category: "LECTURE" },
  "lecture.group_created": { kind: "CREATED", category: "LECTURE" },
  "lecture.group_updated": { kind: "UPDATED", category: "LECTURE" },
  "lecture.group_removed": { kind: "REMOVED", category: "LECTURE" },
  "timetable.changed": { kind: "UPDATED", category: "LECTURE" },
  "timetable.ready": { kind: "READY", category: "LECTURE" },
  "prep.ready": { kind: "READY", category: "PLAN" },
  "sync_conflict.exam": { kind: "CONFLICT", category: "EXAM" },
  "sync_conflict.lecture": { kind: "CONFLICT", category: "LECTURE" },
  "sync_conflict.overlap": { kind: "CONFLICT", category: "PLAN" },
  "steward.moved": { kind: "UPDATED", category: "PLAN" },
  "steward.morning": { kind: "READY", category: "PLAN" },
  // zen: campus notices with no zenflow counterpart
  "marks.updated": { kind: "UPDATED", category: "EXAM" },
  "fees.owed": { kind: "READY", category: "PLAN" },
  "login.refused": { kind: "UPDATED", category: "PLAN" },
} as const satisfies Record<
  string,
  { kind: NotificationEventKind; category: NotificationCategory }
>;

/** The `eventName` values a notification row can carry. */
export type NotificationEventName = keyof typeof NOTIFICATION_EVENTS;

/** Narrows a wire string to a known event name. */
export function isNotificationEventName(
  eventName: string,
): eventName is NotificationEventName {
  return Object.prototype.hasOwnProperty.call(NOTIFICATION_EVENTS, eventName);
}

/**
 * Classify a notification's {@link NotificationDto.eventName}. An unknown name
 * (a row written by a newer backend) reads as a plain update instead of throwing,
 * so one row cannot break the inbox.
 */
export function notificationEventKind(
  eventName: string,
): NotificationEventKind {
  return isNotificationEventName(eventName)
    ? NOTIFICATION_EVENTS[eventName].kind
    : "UPDATED";
}

/**
 * The category of a notification's {@link NotificationDto.eventName}. An unknown
 * name reads as `PLAN`, the generic section, instead of throwing.
 */
export function notificationCategory(eventName: string): NotificationCategory {
  return isNotificationEventName(eventName)
    ? NOTIFICATION_EVENTS[eventName].category
    : "PLAN";
}

/** One notification as returned by the notifications endpoints. */
export interface NotificationDto {
  id: string;
  /**
   * Stable machine-readable slug ("assignment.created", "lecture.removed",
   * "sync_conflict.exam", …) — safe to switch on, unlike `title`/`content`.
   * See {@link notificationEventKind} and {@link notificationCategory} for
   * the classifications derived from this.
   */
  eventName: string;
  title: string;
  content: string;
  /**
   * ISO-8601 end instant of the fixed session behind this row (its
   * `scheduledStartTime` + duration) — the "due"/"at" time the inbox shows for
   * an assignment, exam or lecture. A group row carries its representative
   * session's end, which places the row on that session's day. Null for removals.
   */
  eventEndsAt: string | null;
  /** ISO-8601 instant the notification was raised. */
  sentAt: string;
  /** ISO-8601 instant the user read it, or null while unread. */
  readAt: string | null;
  /**
   * ISO-8601 instant the user acted on it (created the prep task, dismissed the
   * suggestion, …), or null. Distinct from {@link readAt}: seeing a
   * notification is not acting on it.
   */
  actionTakenAt: string | null;
  /**
   * The calendar session this notification points at — the row the watcher just
   * wrote — or null for notifications with no session behind them.
   */
  sessionId: string | null;
  /**
   * The steward plan a `steward.moved` row can undo (`POST /sessions/plans/:planId/undo`),
   * or null. Null once {@link actionTakenAt} is set.
   */
  planId: string | null;
  /**
   * The type of {@link sessionId}'s session, or null without a session. A
   * reminder takes its icon and colour from this.
   */
  sessionType: SessionType | null;
  /**
   * For a `CONFLICT` row (see {@link notificationEventKind}): ids of the
   * user's own flexible tasks that a sync landed on top of ("Reschedule them
   * all?" — `POST /notifications/:id/reschedule-conflicts`). Empty otherwise.
   */
  conflictSessionIds: string[];
}

/** `data` payload for `POST /notifications/:id/reschedule-conflicts`. */
export interface RescheduleConflictsResponse {
  /** Tasks successfully re-placed (each recorded as a `SYSTEM_MOVE`). */
  rescheduled: DisplacedSessionRef[];
  /**
   * Tasks that could not be re-placed conflict-free (still conflicting).
   */
  failedSessionIds: string[];
  /** Undo handle for every move this call made (`POST /sessions/undo/:groupId`). Absent when nothing moved. */
  undoGroupId?: string;
}

export interface DisplacedSessionRef {
  id: string;
  /** ISO-8601 previous start. */
  from: string;
  /** ISO-8601 new start. */
  to: string;
}

/** `data` payload for `GET /notifications`. */
export interface NotificationsListResponse {
  notifications: NotificationDto[];
  /**
   * Unread count across the whole inbox, **not** just the returned page — it
   * drives the badge, which must not shrink as the user pages.
   */
  unreadCount: number;
}

/** SSE event name: the student's profile was read from the portal. */
export const PROFILE_STREAM_EVENT = "profile";

/** `data` of a `profile` SSE event. */
export interface ProfileStreamData {
  name: string;
}

/** SSE event name: one step of a manual sync finished. */
export const SYNC_STEP_STREAM_EVENT = "sync.step";

/** A manual sync's steps: portal courses, timetable and exams; LMS review schedule. */
export type SyncStep = "courses" | "timetable" | "exams" | "review";

/** `data` of a `sync.step` SSE event; `ok` is false when a request in that step failed. */
export interface SyncStepStreamData {
  step: SyncStep;
  ok: boolean;
}
