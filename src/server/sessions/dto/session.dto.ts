import {
  MAX_BATCH_PREVIEW,
  MAX_LOCATION_LENGTH,
  MAX_SESSION_CLOCKS,
  MAX_SESSION_DAYS,
  MAX_SITTING_STRETCH_MINUTES,
  MAX_SITTINGS,
  MAX_TITLE_LENGTH,
  SESSION_WINDOWS,
  SLOT_MINUTES,
  isFlexible,
  type Clock,
  type SessionType,
  type SessionWindow,
  type UpdateSessionInput,
} from "@/shared";

export const SESSION_TYPES: SessionType[] = [
  "TASK",
  "ASSIGNMENT",
  "EXAM",
  "LECTURE",
  "DND",
];

/** A DND repeat is daily, weekly or monthly: the lens offers only these, and a sub-daily rule would expand too far. */
const DND_REPEAT_PATTERN = /(^|;)FREQ=(DAILY|WEEKLY|MONTHLY)(;|$)/i;
/** `HH:mm`, `25:00` allowed for a clock ending past midnight. */
const CLOCK_PATTERN = /^([01]\d|2[0-5]):[0-5]\d$/;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TITLE_LENGTH = { message: "Title must be at most 60 characters." };
const LOCATION_LENGTH = { message: "Location must be at most 200 characters." };

/** A clock range. `to` must come after `from`; zero-padded times compare as text. */
export class ClockDto implements Clock {
  from!: string;

  to!: string;
}

/** A sitting the student set in the preview: kept as it is. */
export class SittingDto {
  start!: string;

  durationMinutes!: number;
}

/**
 * The 3-tab create form, flattened. `type` discriminates:
 *
 * - `TASK` / `ASSIGNMENT`: the engine places them by `deadline`, 7 days out when omitted.
 * - `EXAM` / `LECTURE` / `DND`: require `scheduledStartTime`; no deadline;
 *   one-off or repeating.
 */
export class ReaderRefDto {
  captureId!: string;

  index!: number;
}

export class CreateSessionDto {
  /** The reader capture and item this create came from; records what the student kept. */
  reader?: ReaderRefDto;

  type!: SessionType;

  title!: string;

  note?: string | null;

  location?: string | null;

  /** Up to 2 alarms, minutes before start; `[]`, `null` or omitted uses the user's default. */
  reminderMinutes?: number[];

  /** Positive whole minutes (required). */
  durationMinutes!: number;

  /** Length of one sitting, at most the task. Not stored. */
  sittingMinutes?: number;

  /** `TASK` / `ASSIGNMENT` only; omitted is due in 7 days (`UNDATED_DUE_DAYS`). */
  deadline?: string;

  /** `TASK` / `ASSIGNMENT` only: the length is the app's guess, not the user's words. Not stored. */
  durationGuessed?: boolean;

  /** `TASK` / `ASSIGNMENT` only: never start earlier than this instant. */
  notBefore?: string | null;

  /** `TASK` / `ASSIGNMENT` only: keep it inside one of these parts of the day (local time). */
  windows?: SessionWindow[];

  /** `TASK` / `ASSIGNMENT` only: keep it inside one of these clock ranges (local time). */
  clocks?: ClockDto[] | null;

  /** `TASK` / `ASSIGNMENT` only: place it on one of these local `YYYY-MM-DD` days. */
  days?: string[];

  /** `TASK` / `ASSIGNMENT` only: sittings kept as they are; the rest of the work is placed around them. */
  sittings?: SittingDto[];

  /** Preview only: time the other unsaved items of the same capture take. */
  taken?: SittingDto[];

  /** `DND` or `LECTURE` over 120 days; `TASK` over 30 days from today. Bare RRULE, no DTSTART. `null` or omitted is one-off. */
  rrule?: string | null;

  /** `TASK` only: sitting titles in order, spread over the sittings placed. */
  steps?: string[];

  /** Required for the fixed types; optional for `TASK`/`ASSIGNMENT`, which then keep this start. */
  scheduledStartTime?: string;

  /** The lecture, exam or assignment this `TASK` prepares for. */
  prepForSessionId?: string;

  /** zen: the session this is another sitting of. */
  joins?: string;

  /** zen: `EXAM` only: the prep tasks saved just before, linked as the exam is made. Not stored. */
  prepIds?: string[];
}

/** `POST /sessions/preview/batch`: items in placement order, previewed on one shared snapshot. */
export class BatchPreviewSessionsDto {
  items!: CreateSessionDto[];
}

/** `PATCH /sessions/:id`: every field is a plain diff; omit to leave unchanged. */
export class UpdateSessionDto implements UpdateSessionInput {
  title?: string;

  note?: string | null;

  location?: string | null;

  durationMinutes?: number;

  /** ISO-8601 deadline (TASK only). `null` clears it on a placed session. */
  deadline?: string | null;

  /** TASK only: earliest start. `null` clears it. */
  notBefore?: string | null;

  /** TASK only: parts of the day; the task goes in any of them. `[]` clears them. */
  windows?: SessionWindow[];

  /** TASK only: clock ranges; the task goes in any of them. `null` or `[]` clears them. */
  clocks?: ClockDto[] | null;

  /** TASK only: local `YYYY-MM-DD` days; the task goes on any of them. `[]` clears them. */
  days?: string[];

  /** Up to 2 alarms, minutes before start; `[]` uses the user's default. */
  reminderMinutes?: number[];

  /** ISO-8601 instant: a drag or resize moves it. */
  scheduledStartTime?: string | null;
}
