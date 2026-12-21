import type { SessionSource, SessionType } from "../generated/prisma";

/** One `Session` row, as the sessions service loads and maps it. */
export type { Session as SessionRow } from "../generated/prisma";

/** The one place a fixed (already scheduled, never placed) `Session` row is inserted: a student's own, or a sync's. */
export interface FixedSessionInput {
  /** Minutes before start, at most 2; empty uses the user's default. */
  reminderMinutes?: number[];
  userId: string;
  /** Never `TASK` — a task is placed by the scheduler, not pinned. */
  type: Exclude<SessionType, "TASK">;
  source: SessionSource;
  title: string;
  note?: string | null;
  /** Free-text location (room / building); null/absent when unknown. */
  location?: string | null;
  upstreamLocation?: string | null;
  /** Positive multiple of 15: imported fixed times keep their real clock (invariant #3). */
  durationMinutes: number;
  /** Where the block sits; fixed sessions are always scheduled. */
  scheduledStartTime: Date;
  /** Upstream identity for ingested rows; null/absent for user-created ones. */
  externalKey?: string | null;
  /**
   * Portal `ScheduleStudyUnitID` — set only for a portal-ingested `LECTURE`,
   * the grouping key for the timetable-group bulk-delete routes. Null/absent
   * for every other fixed session (including a user-pinned one).
   */
  scheduleStudyUnitId?: string | null;
  /** Moodle course id for an LMS-ingested ASSIGNMENT / EXAM; null/absent otherwise. */
  lmsCourseId?: number | null;
  /** Shared by the rows of one repeating series; null/absent for a one-off. */
  seriesId?: string | null;
}
