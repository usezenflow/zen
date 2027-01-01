// The reader's contract: `POST /nlu/read` turns text into items. Times are wall clock in the user's zone.
import type { Clock, SessionType, SessionWindow } from "./task";

export type ReaderItemType = "TASK" | "ASSIGNMENT" | "EXAM" | "LECTURE" | "DND";
export type ReaderWindow = SessionWindow;
export type ReaderSource = "typed" | "voice" | "paste" | "ocr";
export type ReaderFlag = "weekday_mismatch" | "date_past" | "menu" | (string & {});

/** A wall-clock date, optional time. */
export interface ReaderWC {
  y: number;
  m: number;
  d: number;
  h?: number;
  mi?: number;
}

/** The prep plan the reader writes for an exam. */
export interface ReaderPrep {
  /** The prep task's name, in the text's language. */
  title: string;
  /** 2 to 6 sitting titles, in order. */
  steps: string[];
  /** Total work. */
  workMinutes: number;
  /** Days before the exam that prep may begin. */
  startDays: number;
}

export interface ReaderItem {
  type: ReaderItemType;
  title: string;
  note?: string | null;
  /** "YYYY-MM-DD HH:mm" for EXAM, LECTURE and DND. */
  startsAt?: string;
  /** "YYYY-MM-DD HH:mm" for TASK and ASSIGNMENT. */
  deadline?: string;
  notBefore?: string;
  /** Parts of the day; the task goes in any of them. */
  windows?: ReaderWindow[];
  /** Clock ranges; the task goes in any of them. */
  clocks?: Clock[];
  /** Local `YYYY-MM-DD` days; the task goes on any of them. */
  days?: string[];
  /** Absent for a free task: placement picks the length. */
  durationMinutes?: number;
  /** Length of one sitting: a multiple of 5, 30 to 240, at most `durationMinutes`. */
  sittingMinutes?: number;
  location?: string;
  reminderMinutes?: number[];
  rrule?: string;
  /** EXAM only. With no `startsAt`, the item is prep only and its day is `days[0]`. */
  prep?: ReaderPrep;
  /** zen: shared by an exam read and the study items for it, so the add screen saves them linked. */
  examKey?: string;
  /** zen: the saved event the words name, which this task prepares for. `startsAt` is an ISO instant. */
  prepFor?: { id: string; title: string; type: SessionType; startsAt: string };
  /** Rows of one recurring task share a key: one plan on the server. */
  planKey?: string;
  confidence: number;
  /** Fields the reader filled from a default, not from the text. */
  inferred: string[];
  flags: ReaderFlag[];
  /** Other stamps the user can pick, for a weekday mismatch. */
  alternatives: string[];
  evidence: string;
  /** Pre-checked: confident and with no defaulted date or time. */
  checked: boolean;
}

export type ReaderDropReason = "not_mine" | "optional" | "expired";

export interface ReaderDropped {
  quote: string;
  reason: ReaderDropReason;
}

/** A phrase underlined in the input. Offsets point into the raw text. */
export interface ReaderMention {
  kind: "date" | "time" | "place" | "course";
  start: number;
  end: number;
}

/** A fix the reader applied to the input: `to` replaces the raw text in `start`..`end`. */
export interface ReaderRepair {
  start: number;
  end: number;
  to: string;
}

export interface ReaderResult {
  items: ReaderItem[];
  dropped: ReaderDropped[];
  mentions: ReaderMention[];
  /** Offsets point into the raw text. */
  repairs: ReaderRepair[];
  /** Id of the stored capture. */
  captureId?: string;
}

/** Body of `POST /nlu/read`. `ref` defaults to now in the user's zone. */
export interface ReadRequest {
  text: string;
  source: ReaderSource;
  hint?: string;
  ref?: ReaderWC;
}

/** Longest text one read accepts. */
export const AGENT_TEXT_MAX = 5000;

/** Longest edit line `POST /nlu/edit` and `POST /sessions/:id/preview` callers send. */
export const EDIT_TEXT_MAX = 300;

/** Longest current note an edit sends as context. */
export const EDIT_NOTE_MAX = 4000;

/** Longest `hint` of a read. */
export const READER_HINT_MAX = 200;

/** Body of `POST /nlu/edit`: one edit line for a session. */
export interface EditRequest {
  text: string;
  source: ReaderSource;
  ref?: ReaderWC;
  /** The session's current title, read by the model as context. */
  title?: string;
  /** The session's current note HTML, read by the model as context. */
  note?: string | null;
}

/** zen: sessions an edit line adds to an item or takes from it; the other fields say when, how long and where. */
export interface SittingsEdit extends Omit<EditFields, "sittings"> {
  /** How many; absent is one on each of `days`, else one, and for a drop every one that matches. */
  n?: number;
  drop?: true;
  /** `n` on each day of `range`. */
  daily?: true;
  /** The session the line is said on. */
  here?: true;
}

/** What an edit line asks to change; every field absent when the line says nothing. */
export interface EditFields {
  /** zen: "thêm 1 buổi tối nay". The other fields are about the item itself. */
  sittings?: SittingsEdit[];
  /** Length change, minutes. */
  by?: number;
  /** New length, minutes. */
  len?: number;
  /** Moves the start. */
  shift?: { minutes?: number; days?: number };
  /** Start, minutes of the day. */
  time?: number;
  /** zen: end, minutes of the day: the start stays unless the end is not after it. */
  end?: number;
  /** zen: `end` was said with no am or pm, so it may be 12 hours later. */
  endHalf?: boolean;
  /** Local days `YYYY-MM-DD`, inclusive. */
  range?: { from: string; to?: string };
  /** The latest day of the range with room wins, not the first: "before Friday". */
  latest?: boolean;
  /** "T6 or T7". */
  days?: string[];
  /** Clock bounds, minutes of the day. */
  after?: number;
  before?: number;
  /** zen: `[]` clears them: "bỏ tối". */
  windows?: ReaderWindow[];
  /** "YYYY-MM-DD HH:mm". zen: `""` clears it: "bỏ hạn". */
  deadline?: string;
  /** "Extend by 2 days". */
  deadlineDays?: number;
  anchor?: "afterExam" | "beforeExam";
  /** New title, 1 to 60 chars. */
  title?: string;
  /** The whole new note HTML; `""` clears it. */
  note?: string;
  /** New place; `""` clears it. */
  location?: string;
  /** Minutes before start, up to 2 (`MAX_SESSION_REMINDERS`). */
  reminders?: number[];
}

/** Session type of a fixed item the client adds. */
export type NluAddKind = "lecture" | "exam" | "assignment" | "dnd";
