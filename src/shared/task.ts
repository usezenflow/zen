import { SLOT_MINUTES } from "./view";

/**
 * What kind of session this is.
 *
 * - `TASK` — flexible study work: has a `deadline`, placed on the calendar by
 *   the scheduling engine, freely draggable/resizable.
 * - `ASSIGNMENT` — flexible like a `TASK`: the engine places it before its
 *   `deadline`. A user-set deadline is at most 2 months out.
 * - `EXAM` / `LECTURE` — fixed events: the user (or an LMS/portal sync) pins a
 *   concrete `scheduledStartTime`; no `deadline`, not moved by the engine.
 * - `DND` — a do-not-disturb block: fixed time, excluded from scheduling (the
 *   engine schedules *around* it).
 * - `HOLIDAY` — an all-day event or holiday synced from the phone calendar:
 *   read only, shown on the calendar, never blocks scheduling.
 *
 * A repeat rule writes one row per occurrence, and each row is edited or
 * deleted on its own.
 */
export type SessionType =
  | "TASK"
  | "ASSIGNMENT"
  | "EXAM"
  | "LECTURE"
  | "DND"
  | "HOLIDAY";

/** Where a session came from. */
export type SessionSource =
  | "USER"
  | "LMS"
  | "PORTAL"
  | "AUTO"
  /** Busy time imported from the user's phone calendar: read only. */
  | "DEVICE";

/** Part of the day a flexible task may be placed in (local time). */
export const SESSION_WINDOWS = ["EARLY_MORNING", "MORNING", "NOON", "AFTERNOON", "NIGHT", "MIDNIGHT"] as const;
export type SessionWindow = (typeof SESSION_WINDOWS)[number];
/** Local start hour (inclusive) and end hour (exclusive) of each window. 06:00 is in both EARLY_MORNING and MORNING. */
export const SESSION_WINDOW_HOURS: Record<SessionWindow, readonly [number, number]> = {
  EARLY_MORNING: [0, 7],
  MORNING: [6, 11],
  NOON: [11, 13],
  AFTERNOON: [13, 18],
  NIGHT: [18, 22],
  MIDNIGHT: [22, 24],
};

/** A local clock range; `to` may be `25:00`. */
export interface Clock {
  /** `HH:mm`. */
  from: string;
  /** `HH:mm`, after `from`. */
  to: string;
}
/** Most clock ranges one task holds. */
export const MAX_SESSION_CLOCKS = 6;
/** Most local days one task holds. Matches `services/bandit/src/schemas_plan.py`. */
export const MAX_SESSION_DAYS = 120;

function clockMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Allowed local minutes of day for a `TASK`: its parts and clock ranges, sorted
 * and merged when they touch. `[]` when both are empty (any time).
 */
export function allowedRanges(windows: SessionWindow[], clocks: Clock[]): [number, number][] {
  const raw = [
    ...windows.map((w): [number, number] => [SESSION_WINDOW_HOURS[w][0] * 60, SESSION_WINDOW_HOURS[w][1] * 60]),
    ...clocks.map((c): [number, number] => [clockMinutes(c.from), clockMinutes(c.to)]),
  ].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [lo, hi] of raw) {
    const last = out[out.length - 1];
    if (last && last[1] >= lo) last[1] = Math.max(last[1], hi);
    else out.push([lo, hi]);
  }
  return out;
}

/** Every length is a multiple of this many minutes. Placement starts still scan the 30 minute grid. */
export const DURATION_STEP_MINUTES = 5;
/** Shortest length in minutes; longer work is split into chunks. */
export const MIN_TASK_MINUTES = DURATION_STEP_MINUTES;
/** A length to the nearest 5 minutes, at least 5. */
export const roundDuration = (minutes: number): number =>
  Math.max(MIN_TASK_MINUTES, Math.round(minutes / DURATION_STEP_MINUTES) * DURATION_STEP_MINUTES);
/** A deadline closer than this is urgent: the task may start at now, and it cannot be deferred. Mirrored in services/bandit/src/plan.py. */
export const URGENT_MS = 3 * 60 * 60_000;
/** Whether `deadline` is under 3 hours away and not yet passed. */
export const isUrgent = (deadline: string | Date | null | undefined, now: Date): boolean => {
  if (!deadline) return false;
  const left = new Date(deadline).getTime() - now.getTime();
  return left > 0 && left < URGENT_MS;
};
/** A length down to 5 minutes, for a span it must fit inside; at least 5. */
export const floorDuration = (minutes: number): number =>
  Math.max(MIN_TASK_MINUTES, Math.floor(minutes / DURATION_STEP_MINUTES) * DURATION_STEP_MINUTES);
/** Longest task or plan: 40 hours. Longer work is split into sittings. */
export const MAX_TASK_MINUTES = 2400;
/** Longest length when editing a saved session: 4 hours. 40 hours is for creation only. */
export const MAX_EDIT_MINUTES = 240;
/** Longest single sitting: nobody works longer straight. A longer task is cut into sittings. */
export const MAX_SITTING_MINUTES = 120;
/** Longest stated or stretched sitting: twice a normal one. */
export const MAX_SITTING_STRETCH_MINUTES = 2 * MAX_SITTING_MINUTES;
/** Most split sittings a long task is split into: 40 hours in all, spread over days. */
export const MAX_SPLIT_CHUNKS = 27;
/** Most held sittings sent on one create: a day of half hours. */
export const MAX_SITTINGS = 48;

/** Equal chunks, remainder on the later ones, in 60 minute steps for whole hours else `SLOT_MINUTES`. */
export function chunkMinutes(total: number, parts = 0): number[] {
  // An off-grid total (a legacy or imported length) splits in 5 minute units so chunks still sum to it.
  const unit = total % SLOT_MINUTES === 0 ? SLOT_MINUTES : DURATION_STEP_MINUTES;
  // Asked-for parts never make a chunk over the cap or under one unit.
  const n = Math.max(
    Math.ceil(total / MAX_SITTING_MINUTES),
    Math.min(parts, Math.floor(total / unit)),
  );
  // Whole hours use 60 minute steps only while the largest chunk stays within a sitting.
  const step =
    total % 60 === 0 &&
    total / 60 >= n &&
    Math.ceil(total / 60 / n) * 60 <= MAX_SITTING_MINUTES
      ? 60
      : unit;
  const units = total / step;
  const base = Math.floor(units / n);
  const extra = units - base * n;
  return Array.from(
    { length: n },
    (_, i) => (base + (i >= n - extra ? 1 : 0)) * step,
  );
}

export interface Session {
  id: string;
  title: string;
  /** HTML. */
  note: string | null;
  /**
   * Free-text location (room / building / campus), or `null`. Set directly by
   * the client for a user-pinned session; written by the DLU watchers from the
   * upstream room for an ingested fixed session.
   */
  location: string | null;
  /** Always a positive whole number of minutes. */
  durationMinutes: number;
  /**
   * ISO-8601 string. Present for `TASK` and `ASSIGNMENT`; `null` for `EXAM` /
   * `LECTURE` / `DND`.
   */
  deadline: string | null;
  type: SessionType;
  source: SessionSource;
  /** Real id of the lecture, exam or assignment this prep `TASK` is for, or `null`. */
  prepForSessionId: string | null;
  /** Free-form labels. */
  /**
   * ISO-8601 instant, or null when unscheduled. For fixed types it is set
   * directly by the client; for `TASK` the engine places it, and drag/resize
   * are plain field writes via `PATCH /sessions/:id`.
   */
  scheduledStartTime: string | null;
  /** Up to 2 alarms, minutes before start, largest first. `[]` uses the user's default; `[0]` means no alarm. */
  reminderMinutes: number[];
  /**
   * The portal's course-section id (`ScheduleStudyUnitID`) for a
   * portal-ingested `LECTURE` meeting — the grouping key behind the
   * `DELETE /sessions/timetable-group/:sessionId[/from]` routes
   * ({@link RemoveTimetableGroupResponse}). `null` for every other session,
   * including a user-created recurring `LECTURE`.
   */
  timetableGroupId: string | null;
  /** Shared by the sittings of one split plan, or `null`. Scopes a `plan` delete (see {@link BulkDeleteItem}). */
  planGroupId?: string | null;
  /** Shared by the rows of one repeating series, or `null`. */
  seriesId?: string | null;
  /** An EXAM's format as the portal names it, e.g. Tự luận. Set by `GET /sessions`. */
  examFormat?: string | null;
  /** Credits of the course an EXAM belongs to. Set by `GET /sessions`. */
  credits?: number | null;
  /**
   * The course this session belongs to, or `null`: `lms:<Moodle course id>`
   * for an LMS item, `portal:<ScheduleStudyUnitID>` for a portal meeting or
   * exam.
   */
  courseKey: string | null;
  /**
   * `true` when a scheduled `TASK` ends after its `deadline`. Clients render it
   * with the red "late" block style. Always `false` for the fixed types and
   * for unscheduled tasks.
   */
  late: boolean;
  /** `TASK` only: the engine never starts it before this ISO-8601 instant. */
  notBefore?: string | null;
  /** `TASK` only: the engine keeps it inside one of these parts of the day. `[]` is any time. */
  windows: SessionWindow[];
  /** `TASK` only: the engine keeps it inside one of these clock ranges. `null` is any time. */
  clocks: Clock[] | null;
  /** `TASK` only: the engine places it on one of these local `YYYY-MM-DD` days. `[]` is any day. */
  days: string[];
  /** ISO-8601 instant the user marked the session complete, or `null`. */
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Create a flexible study task — engine-scheduled, deadline-driven. */
export interface CreateTaskInput {
  type: "TASK";
  title: string;
  note?: string | null;
  /** Free-text location (room / building), optional. */
  location?: string | null;
  /** Positive whole minutes. */
  durationMinutes: number;
  /** Length of one sitting, 30 to 240 minutes and at most `durationMinutes`; "3 sittings of 2 h" is 360 in sittings of 120. Not stored. */
  sittingMinutes?: number;
  /** ISO-8601 deadline — required for a `TASK`. */
  deadline: string;
  /** Earliest start, ISO-8601. Optional. */
  notBefore?: string | null;
  /** Parts of the day; the task goes in any of them. Optional. */
  windows?: SessionWindow[];
  /** Clock ranges; the task goes in any of them. Optional. */
  clocks?: Clock[];
  /** Local `YYYY-MM-DD` days; the task goes on any of them. Optional. */
  days?: string[];
  /** Sittings the student set in the preview: saved as they are; the server places only the rest of the work. */
  sittings?: { start: string; durationMinutes: number }[];
  /** Preview only: time the other unsaved items of the same capture take. */
  taken?: { start: string; durationMinutes: number }[];
  /** The lecture, exam or assignment this task prepares for. */
  prepForSessionId?: string;
  /** Sitting titles in order, spread over however many sittings the placer makes. At most 8, each 1 to 60 characters. */
  steps?: string[];
  /** The length is the app's guess, not the user's words; the engine may cut its work to fit. Not stored. */
  durationGuessed?: boolean;
}

/** Create an ASSIGNMENT: flexible, placed by the engine before its deadline. */
export interface CreateAssignmentInput {
  type: "ASSIGNMENT";
  title: string;
  note?: string | null;
  /** Free-text location (room / building), optional. */
  location?: string | null;
  /** Positive whole minutes. */
  durationMinutes: number;
  /** ISO-8601 deadline, at most 2 months out. The engine places the session before it. */
  deadline: string;
  /** Sittings the student set in the preview: saved as they are; the server places only the rest of the work. */
  sittings?: { start: string; durationMinutes: number }[];
  /** Preview only: time the other unsaved items of the same capture take. */
  taken?: { start: string; durationMinutes: number }[];
  /** The length is the app's guess, not the user's words; the engine may cut its work to fit. Not stored. */
  durationGuessed?: boolean;
}

/** Create a fixed-time event the engine does not move. */
export interface CreateFixedSessionInput {
  type: "EXAM" | "LECTURE";
  title: string;
  note?: string | null;
  /** Free-text location (room / building), optional. */
  location?: string | null;
  /** Positive whole minutes (the client derives it from start/end pickers). */
  durationMinutes: number;
  /** ISO-8601 instant — required; there is no deadline for a fixed session. */
  scheduledStartTime: string;
  /** Bare RRULE (no DTSTART) that repeats the block from `scheduledStartTime`. Omit for a one-off. */
  rrule?: string | null;
  /** `EXAM` only: prep tasks saved just before, linked to it as it is made. Not stored. */
  prepIds?: string[];
}

/** Create a do-not-disturb block, optionally recurring. */
export interface CreateDndInput {
  type: "DND";
  title: string;
  note?: string | null;
  /** Free-text location (room / building), optional. */
  location?: string | null;
  durationMinutes: number;
  scheduledStartTime: string;
  /** Bare RRULE (no DTSTART) that repeats the block from `scheduledStartTime`. Omit for a one-off. */
  rrule?: string | null;
}

export const MAX_TITLE_LENGTH = 60;
export const MAX_LOCATION_LENGTH = 200;
export const MAX_BATCH_PREVIEW = 50;

export type CreateSessionInput = (
  | CreateTaskInput
  | CreateAssignmentInput
  | CreateFixedSessionInput
  | CreateDndInput
) & {
  /** The reader capture and item index this create came from. */
  reader?: { captureId: string; index: number };
  /** zen: the id of a session this one is another sitting of: it joins that one's repeat, prep or plan, and stays where it is put. */
  joins?: string;
};

/**
 * Generic metadata / reschedule / resize update — one endpoint
 * (`PATCH /sessions/:id`) covers all of it. Each field is a plain diff applied
 * directly.
 */
export interface UpdateSessionInput {
  title?: string;
  /** Up to 2 alarms, minutes before start. `[]` uses the user's default. */
  reminderMinutes?: number[];
  note?: string | null;
  /** Free-text location (room / building). `null` clears it; omit to leave unchanged. */
  location?: string | null;
  durationMinutes?: number;
  /** ISO-8601 deadline (TASK and ASSIGNMENT). `null` clears it on a placed session; omit to leave unchanged. */
  deadline?: string | null;
  /** TASK only: earliest start, ISO-8601. `null` clears it. */
  notBefore?: string | null;
  /** TASK only: parts of the day; the task goes in any of them. `[]` clears them. */
  windows?: SessionWindow[];
  /** TASK only: clock ranges; the task goes in any of them. `null` or `[]` clears them. */
  clocks?: Clock[] | null;
  /** TASK only: local `YYYY-MM-DD` days; the task goes on any of them. `[]` clears them. */
  days?: string[];
  scheduledStartTime?: string | null;
}

export interface SessionsListResponse {
  sessions: Session[];
}

/** `GET /sessions/search` query. */
export interface SessionsSearchQuery {
  q: string;
}

/** `GET /sessions/search` result: the best matches, most similar first. */
export interface SessionsSearchResponse {
  sessions: Session[];
}

/** `POST /sessions` result: the session at its placed start. */
export type CreateSessionResponse = Session & {
  /** Placed outside its stated hours because none fit before the deadline. */
  outside?: boolean;
  /** Placed before its not-before because nothing after it fit before the deadline. */
  early?: boolean;
  /** Every row id this create wrote (split sittings or repeat occurrences), for Undo. */
  createdIds?: string[];
};

/** `POST /sessions/preview` result: where the session would land. Nothing is saved. */
export interface SessionPreview {
  /** ISO-8601 starts, earliest first. Empty when there is no room. */
  slots: { start: string; durationMinutes: number }[];
  /** Placed outside its stated hours because none fit before the deadline. */
  outside?: boolean;
  /** Placed before its not-before because nothing after it fit before the deadline. */
  early?: boolean;
}

/** `POST /sessions/preview/batch` body: items in placement order. */
export interface BatchPreviewSessionsInput {
  items: CreateSessionInput[];
}
export type BatchPreviewItem = SessionPreview & { error?: string };
/** `POST /sessions/preview/batch` reply: one entry per input item. */
export interface BatchPreviewSessionsResponse {
  items: BatchPreviewItem[];
}

/** `POST /sessions/:id/preview` result: what `PATCH /sessions/:id` with the same body would save. Saves nothing. */
export interface EditPreview {
  /** The edited session at its new values. */
  session: Session;
  /** Other sessions the placer moves for it, ISO-8601 starts. */
  moved: {
    id: string;
    title: string;
    type: SessionType;
    from: string;
    to: string;
  }[];
  /** The session ends past its deadline: no room before it, even after moving flexible tasks. */
  late: boolean;
  /** Placed outside its stated hours because none fit before the deadline. */
  outside?: boolean;
  /** Placed before the task's not-before because nothing after it fit before the deadline. */
  early?: boolean;
}

/** `PATCH /sessions/:id` result. */
export type UpdateSessionResponse = Session & {
  /** The plan this save ran; null when none ran or it moved nothing. Undo it with POST /sessions/plans/:planId/undo. */
  planId: string | null;
  /** Placed outside its stated hours because none fit before the deadline. */
  outside?: boolean;
  /** Placed before its not-before because nothing after it fit before the deadline. */
  early?: boolean;
};

/** `POST /sessions/:id/continue` result: the session, and the follow-up sitting placed after it. */
export interface ContinueSessionResponse {
  session: Session;
  followUp: Session;
}

export interface SessionDetailResponse extends Session {
  /** Live prep `TASK`s linked to this session. */
  prepSessions: Session[];
  /** For a prep plan: the lecture occurrence, exam or assignment it prepares for, else `null`. */
  prepTarget: Session | null;
  /** zen: every live occurrence of its series, itself included; empty off a series. */
  seriesSessions?: Session[];
  /** The Moodle course name of an LMS-ingested session, else `null`. */
  courseName?: string | null;
}

/**
 * Result of `DELETE /sessions/:id`: the deleted row's id, and the prep `TASK`s
 * removed with it.
 */
export interface RemoveSessionResponse {
  id: string;
  /** Prep `TASK`s removed with a lecture or exam. */
  removedPrepIds: string[];
}

/**
 * Whether the scheduler places this session and may move it: any `TASK` or
 * `ASSIGNMENT`. Mirrors `backend/src/scheduler/core/flexible.ts`.
 */
export function isFlexible(s: { type: string }): boolean {
  return s.type === "TASK" || s.type === "ASSIGNMENT";
}

const HOUR_MS = 3_600_000;

/** The time an exam's prep sittings must end by: 12 hours before it starts, 2 when it is under a day away. */
export function prepDue(examStart: Date, now: Date): Date {
  const lead = examStart.getTime() - now.getTime() < 24 * HOUR_MS ? 2 : 12;
  return new Date(examStart.getTime() - lead * HOUR_MS);
}

/** A non-Zenflow event imported from the phone calendar. */
export interface DeviceCalendarEventInput {
  /** Stable per-occurrence key starting with `device:`. */
  externalKey: string;
  /** All-day phone events save as `HOLIDAY` (read-only); timed events save as `DND` (busy). */
  type: "HOLIDAY" | "DND";
  title: string;
  scheduledStartTime: string;
  durationMinutes: number;
  location?: string | null;
  note?: string | null;
}

/** Body of `PUT /sessions/device`: mirrors non-Zenflow phone events in `[from, to]`. */
export interface SyncDeviceEventsInput {
  from: string;
  to: string;
  events: DeviceCalendarEventInput[];
}

/** Reply of `PUT /sessions/device`. */
export interface SyncDeviceEventsResponse {
  upserted: number;
  removed: number;
}

/** When completing a session at `startMs` opens its follow-up: 30% of its length in minutes, rounded up. */
export function completionOpensAt(startMs: number, durationMinutes: number): number {
  return startMs + Math.ceil((durationMinutes * 3) / 10) * 60_000;
}
