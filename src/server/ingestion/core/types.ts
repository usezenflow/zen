/**
 * Shapes the pure DLU ingestion parsers produce.
 *
 * These are **internal** to the backend — they are not part of the FE/BE
 * contract in `@zenflow/shared`, because nothing here ever crosses the wire.
 * They are the hand-off between `ingestion/core/*` (pure parsing) and the
 * ingestion I/O layer (the watchers, which turn a {@link ParsedBlock} into a
 * `Session` row and a `Notification`).
 *
 * Unlike the wire types, instants here are real `Date`s: the parsers hand
 * straight to Prisma, which wants `Date`.
 */

import type { SessionSource } from "../../generated/prisma";
import type { NotificationEventName } from "@/shared";
import type { ExamFormat } from "../../nlu/types";

/**
 * Every `SessionType` an ingested item can land as. Never `DND`.
 *
 * `TASK` is an LMS assignment block. It is stored as a flexible `ASSIGNMENT`
 * row, placed by the scheduler before its deadline (ADR-0004). Legacy fixed
 * `ASSIGNMENT` rows have no deadline; the materializer leaves them alone.
 */
export type IngestedSessionType = "ASSIGNMENT" | "EXAM" | "LECTURE" | "TASK";

/**
 * One calendar block recovered from an upstream payload — everything the
 * watcher needs to write a fixed `Session` row and nothing else.
 *
 * Times sit on the 15-minute grid via {@link snapToGrid} (see `grid.ts`), except a portal lecture's exact period minutes.
 */
export interface ParsedBlock {
  /**
   * Stable upstream identity, `"<source>:<kind>:<upstream id>"` — the value
   * that goes into `Session.externalKey` and makes a re-run idempotent via the
   * `[userId, externalKey]` unique index.
   */
  externalKey: string;
  title: string;
  type: IngestedSessionType;
  /**
   * UTC instant the block starts, on the 15-minute grid. For a `TASK` it is
   * the exact due instant instead (the deadline).
   */
  scheduledStartTime: Date;
  /**
   * Positive multiple of 15 (invariant #3). `0` for a `TASK`: it has no fixed
   * block, and the materializer sizes its prep from the deadline.
   */
  durationMinutes: number;
  location: string | null;
  note: string | null;
}

/** A {@link ParsedBlock} from the Moodle calendar, with its course. */
export interface ParsedLmsItem extends ParsedBlock {
  /**
   * The Moodle course this item belongs to. Null when the event carried no usable `course` block.
   */
  lmsCourse: ParsedLmsCourse | null;
  /**
   * Set on a `TASK` only. True when the calendar event no longer offers the
   * "add submission" action, i.e. the student has submitted (see `parse-lms.ts`).
   */
  submitted?: boolean;
}

/** A distinct Moodle course seen in a calendar response — upserted as `LmsCourse`. */
export interface ParsedLmsCourse {
  lmsCourseId: number;
  fullName: string;
}

/** A {@link ParsedBlock} from the portal, with its course section. */
export interface ParsedPortalItem extends ParsedBlock {
  /** Portal `ScheduleStudyUnitID`; joins to `PortalSection.scheduleStudyUnitId`. */
  scheduleStudyUnitId: string | null;

  /**
   * The row's **pre-#56** `externalKey` (`portal:meeting:<WeekScheduleID>`), set
   * only for a `LECTURE`.
   *
   * Carried so `MaterializerService` can find an already-stored session under its
   * old name and rename it in place. Without it, the first run after the #56
   * re-key would insert a duplicate of every lecture and then soft-delete every
   * original — losing each student's `lastMovedAt` and announcing their whole
   * timetable as cancelled. See `external-key.ts` for when this can be removed.
   */
  legacyExternalKey?: string | null;

  /**
   * Meeting day as a `DLU_TZ` wall-clock `'YYYY-MM-DD'`, and the meeting's
   * period span — the coordinates `PortalSectionOccurrence` is keyed on, and the
   * two halves of the lecture `externalKey` that are not the section id.
   *
   * A string rather than a `Date` on purpose: it is the upstream row's own
   * `Ngay`, and storing it as an instant would make the key depend on which
   * timezone read it back.
   *
   * Absent on an `EXAM` (the exam endpoint has no periods — it gives real clock
   * times, and its key is the already-shared `Examination` id).
   */
  meetingDate?: string | null;
  periodId?: number | null;
  numberOfPeriods?: number | null;
  /** Set on an `EXAM` only: the portal's `HinhThucThi`, null when unrecognised. */
  examFormat?: ExamFormat | null;
}

/** A distinct portal section seen in a timetable response — upserted as `PortalSection`. */
export interface ParsedPortalSection {
  scheduleStudyUnitId: string;
  curriculumId: string | null;
  curriculumName: string;
  yearStudy: string;
  termId: string;
  groupNo: string | null;
  teacherName: string | null;
  roomId: string | null;
  buildingName: string | null;
  campusName: string | null;
}

/**
 * An upstream record the parser deliberately dropped, and why.
 *
 * Pure code cannot log, so it *returns* its diagnostics: the watcher writes
 * these onto the run's job item so an item that silently never reached the
 * calendar is explainable after the fact (an out-of-range period, a quiz
 * whose `close` event is in next month's fetch, a malformed date, …).
 */
export interface SkippedItem {
  /** Best available upstream identifier — an `externalKey` where one exists. */
  ref: string;
  reason: string;
}

/** The three fields that identify one meeting of one section. */
export interface PortalLectureKeyParts {
  /** The portal's `ScheduleStudyUnitID` — the section, shared by its students. */
  scheduleStudyUnitId: string;
  /** Meeting day as a `DLU_TZ` wall-clock `'YYYY-MM-DD'`. */
  meetingDate: string;
  /** First teaching period of the meeting (`PeriodID`). */
  periodId: number;
}

/** A snapped half-open span `[startMin, endMin)`, both on the grid. */
export interface GridBlock {
  startMin: number;
  endMin: number;
  /** `endMin - startMin`; always a positive multiple of 15. */
  durationMinutes: number;
}

/** Moodle course block embedded in every calendar event. */
export interface MoodleCourseRef {
  id: number;
  fullname?: string | null;
  shortname?: string | null;
}

/** One event as it appears in `data.weeks[].days[].events[]`. */
export interface MoodleCalendarEvent {
  id: number;
  name: string;
  /** `"assign"`, `"quiz"`, `"attendance"`, … */
  modulename?: string | null;
  /** The activity id — stable across event re-creation. */
  instance?: number | null;
  /** `"due"` for assignments; `"open"` / `"close"` for quizzes. */
  eventtype?: string | null;
  /** Unix epoch **seconds**. */
  timestart: number;
  /** Unix epoch seconds Moodle sorts by; equals `timestart` in practice. */
  timesort?: number | null;
  url: string;
  description?: string | null;
  course?: MoodleCourseRef | null;
  /** The call to action Moodle shows on the event; absent once nothing is due. */
  action?: MoodleEventAction | null;
}

/** `event.action` on a calendar event. */
export interface MoodleEventAction {
  name?: string | null;
  url?: string | null;
  actionable?: boolean | null;
}

/** The `data` object of a `core_calendar_get_calendar_monthly_view` response. */
export interface MoodleMonthlyView {
  weeks?:
    | { days?: { events?: MoodleCalendarEvent[] | null }[] | null }[]
    | null;
}

/** Everything one month's calendar yielded. */
export interface ParsedMonthlyView {
  items: ParsedLmsItem[];
  /** Distinct courses seen, for the `LmsCourse` upsert. */
  courses: ParsedLmsCourse[];
  /** Events deliberately dropped, with the reason, for the job item. */
  skipped: SkippedItem[];
}

/** One row of the `DrawingStudentSchedules` response (fields we read). */
export interface PortalTimetableRow {
  /**
   * The portal's per-meeting id. **Not** the `externalKey` source any more: it is
   * minted per (section, student), so keying on it made a lecture
   * student-specific and blocked the cross-student occurrence cache (issue #56,
   * see `external-key.ts`). Still read, to rename pre-#56 rows in place.
   */
  WeekScheduleID?: number | string | null;
  ScheduleStudyUnitID?: string | null;
  CurriculumName?: string | null;
  /** First teaching period of the meeting. */
  PeriodID?: number | null;
  NumberOfPeriods?: number | null;
  /** Meeting date, `dd/MM/yyyy`. */
  Ngay?: string | null;
  RoomID?: string | null;
  BuildingName?: string | null;
  CampusName?: string | null;
  /** Teacher. */
  FullName?: string | null;
  /** Academic year, `"2026-2027"`. */
  YearStudy?: string | null;
  /** `"HK01"` … */
  TermID?: string | null;
  /** Rendered HTML blob; the only place the curriculum id and group number appear. */
  TKHHienThi?: string | null;
}

/** One row of the `exam` response (fields we read). */
export interface PortalExamRow {
  /** Stable per-exam id — the `externalKey` source. */
  Examination?: number | string | null;
  ScheduleStudyUnitID?: string | null;
  CurriculumID?: string | null;
  CurriculumName?: string | null;
  /** Exam date, `dd/MM/yyyy`. */
  NgayThi?: string | null;
  /** Start time, `"07g30"`. */
  GioThi?: string | null;
  /** Duration in minutes, as a string: `"120"`. */
  ThoiLuong?: string | number | null;
  PhongThi?: string | null;
  DiaDiem?: string | null;
  /** The exam format, with a suffix: `"Báo cáo(TL)"`. */
  HinhThucThi?: string | null;
}

/** Everything one week of the timetable yielded. */
export interface ParsedTimetable {
  items: ParsedPortalItem[];
  /** Distinct sections seen, for the `PortalSection` upsert. */
  sections: ParsedPortalSection[];
  skipped: SkippedItem[];
}

/** Everything one term's exam list yielded. */
export interface ParsedExams {
  items: ParsedPortalItem[];
  skipped: SkippedItem[];
}

/** The three DLU terms, as the portal spells them. */
export type TermId = "HK01" | "HK02" | "HK03";

/** The `(academicYear, semester)` pair the portal takes, plus the term's span. */
export interface ResolvedSemester {
  /** Academic year, `"2026-2027"`. */
  academicYear: string;
  /** Term id. */
  semester: TermId;
  /** Monday 00:00 of the term's opening week, in `tz`. */
  startDate: Date;
  /** Last instant of the term's stop day, in `tz`. */
  endDate: Date;
  /** First instant exams are published, in `tz`. */
  examsFrom: Date;
}

/** A calendar year plus a **1-based** month (1 = January), as Moodle wants it. */
export interface CalendarMonth {
  year: number;
  month: number;
}

export type DigestKind = "created" | "updated" | "removed";

export interface DigestItem {
  type: IngestedSessionType;
  kind: DigestKind;
  /** The live session for `created`/`updated`; `null` for `removed` (soft-deleted). */
  sessionId: string | null;
  title: string;
  startsAt: Date | null;
  endsAt: Date | null;
  /** Where the item came from; stamped by {@link SyncDigest.add}. */
  source?: SessionSource;
}

/** What {@link digestNotifications} asks the materializer to raise. */
export interface DigestNotification {
  sessionId: string | null;
  title: string;
  content: string;
  eventEndsAt: Date | null;
  eventName: NotificationEventName;
  /** Never synthesize a placeholder session behind a digest row. */
  materializeSession: false;
}

/** A (source, type) whose fixed blocks this run wrote — re-check for clashes. */
export interface ConflictCheck {
  source: SessionSource;
  type: IngestedSessionType;
}
