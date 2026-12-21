/** Wire contract of the steward: `POST /v1/plan` and the diff clients show. */
import type { IntervalMs, Learned, TaskKind } from "./placement";

export interface Slot {
  startMs: number;
  durationMinutes: number;
}

export type ChangeReason =
  | "moved"
  | "shortened"
  | "split"
  | "deferred"
  | "late";

export interface Change {
  /** The piece's id: a session id. */
  id: string;
  title: string;
  reason: ChangeReason;
  from: Slot | null;
  /** Empty when the piece went to the later list. */
  to: Slot[];
  /** Placed outside its stated hours because none fit before the deadline. */
  outside?: boolean;
  /** Placed before the task's not-before because nothing after it fit before the deadline. */
  early?: boolean;
}

/** One flexible piece of work: a task, or all open sittings of a plan or prep. */
export interface Piece {
  id: string;
  kind: TaskKind;
  /** Minutes still to do. */
  workMinutes: number;
  /** The least work a guessed length may shrink to; a multiple of 5, at most `workMinutes`. Absent keeps `workMinutes`. */
  minWorkMinutes?: number;
  /** When the task arrived; places a start in its window for the pace feature. */
  arrivalMs: number;
  deadlineMs: number;
  /** Earliest start. Nothing is placed before it; absent means now. */
  notBeforeMs?: number;
  /** The task's own not-before: kept when anything after it fits before the deadline, else dropped and the change marked early. `notBeforeMs` stays hard: sibling order and a repeat's day. */
  preferAfterMs?: number;
  /** The start Later sent it away from; the placer prefers a start 3+ h from it and from now. */
  awayMs?: number;
  /** Shortest and longest sitting. */
  minSit: number;
  maxSit: number;
  /** Current sittings; empty when unplaced. They stay put unless the piece is open. */
  slots: Slot[];
  /** The caller edited it: every sitting not yet started is placed again. */
  open?: boolean;
  seriesId?: string;
  /** Allowed local minutes of day; the end may pass 1440. Absent means any time. */
  ranges?: [number, number][];
  /** Allowed local days since 1970-01-01. Absent means any day. */
  days?: number[];
}

export interface PlanRequest {
  nowMs: number;
  timezone: string;
  pieces: Piece[];
  /** Busy time, already padded by the buffer. */
  fixed: IntervalMs[];
  learned: Learned;
}

export interface PlanResponse {
  /** Only the pieces whose slots changed. `title` is empty; the caller fills it. */
  changes: Change[];
  /** Ids left unscheduled for now. */
  later: string[];
}

/** The diff a client shows: the changes with their reasons, and the key to undo it. */
export interface StewardDiff {
  planId: string;
  changes: Change[];
  later: string[];
}

/** `POST /sessions/plans/:planId/undo`: how many sittings were reverted. */
export interface StewardUndo {
  planId: string;
  reverted: number;
}

export type SeriesScope = "one" | "following" | "range";

/** `PATCH /sessions/series/:seriesId`. */
export interface SeriesPatch {
  fromSessionId: string;
  scope: SeriesScope;
  /** Last local day `YYYY-MM-DD`: grows or shrinks the series, or ends a `range`. */
  until?: string;
  /** Total number of occurrences. */
  count?: number;
  /** Local `HH:mm`. */
  startTime?: string;
  durationMinutes?: number;
}

/** `PATCH /sessions/series/:seriesId`: the changed, added and removed occurrences; `planId` undoes the change. */
export interface SeriesPatchResponse {
  planId: string;
  changed: number;
  added: number;
  removed: number;
}

/**
 * The next `n` local days after the last of `days` (`YYYY-MM-DD`) that the
 * series repeats on. A weekday is in the pattern when it holds more than half
 * the most common weekday's rows, so one moved sitting stays out.
 * shortcut: no rule is stored, so an every-second-week series grows weekly.
 */
export function seriesNextDays(days: string[], n: number): string[] {
  if (!days.length) return [];
  const weekday = (d: string) => {
    const [y, m, day] = d.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, day)).getUTCDay();
  };
  const count = [0, 0, 0, 0, 0, 0, 0];
  for (const d of days) count[weekday(d)]++;
  const max = Math.max(...count);
  const out: string[] = [];
  const first = Date.parse(days.reduce((a, b) => (a < b ? a : b)));
  const firstWeek = new Set(
    days.filter((d) => Date.parse(d) - first < 7 * 86_400_000).map(weekday),
  );
  const last = days.reduce((a, b) => (a > b ? a : b));
  const [y, m, d] = last.split("-").map(Number);
  let t = Date.UTC(y, m - 1, d);
  while (out.length < n) {
    t += 86_400_000;
    const day = new Date(t);
    const w = day.getUTCDay();
    // A short series has not repeated every weekday yet, so its first week counts as the pattern.
    if (count[w] * 2 > max || (max <= 2 && firstWeek.has(w)))
      out.push(day.toISOString().slice(0, 10));
  }
  return out;
}
