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

/** `all` is for `text` only: every sitting, the ones behind too. */
export type SeriesScope = "one" | "following" | "range" | "all";

/** What a sitting says rather than when it is: shared by a whole series in one edit. */
export interface SeriesText {
  title?: string;
  note?: string | null;
  location?: string | null;
  reminderMinutes?: number[];
}

/** `PATCH /sessions/series/:seriesId`. */
export interface SeriesPatch {
  fromSessionId: string;
  scope: SeriesScope;
  /** Last local day `YYYY-MM-DD`: grows or shrinks the series, or ends a `range`. */
  until?: string;
  /** zen: first local day `YYYY-MM-DD`: earlier occurrences from the row on go, or the pattern reaches back to it. */
  start?: string;
  /** Total number of occurrences. */
  count?: number;
  /** zen: the weekdays the series is on from here, JavaScript numbers (an RRULE's BYDAY). */
  byday?: number[];
  /** zen: local days `YYYY-MM-DD` with no occurrence (an RRULE's EXDATE). */
  skip?: string[];
  /** zen: an occurrence moved by hand that changes too: the one the edit was made on. */
  alsoId?: string;
  /** zen: the words of the occurrences in scope. */
  text?: SeriesText;
  /** zen: undoes a `text` change: `was` of its reply, sent back. */
  restore?: ({ id: string } & SeriesText)[];
  /** Local `HH:mm`. */
  startTime?: string;
  durationMinutes?: number;
  /** zen: writes nothing; the reply's `spans` say where the changed and added occurrences would be. */
  dryRun?: boolean;
}

/** `PATCH /sessions/series/:seriesId`: the changed, added and removed occurrences; `planId` undoes the change. */
export interface SeriesPatchResponse {
  planId: string;
  changed: number;
  added: number;
  removed: number;
  /** zen: what a `dryRun` would place. */
  spans?: { start: string; durationMinutes: number }[];
  /** zen: the words `text` replaced, by occurrence. */
  was?: ({ id: string } & SeriesText)[];
}

/** zen: the most rows one series holds: a daily repeat over the 120 days a fixed one is written for. */
export const MAX_SERIES_ROWS = 120;

const DAY_MS = 86_400_000;
const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const dayAfter = (day: string) =>
  new Date(Date.parse(day) + DAY_MS).toISOString().slice(0, 10);

/**
 * The weekdays a series repeats on. A weekday is in the pattern when it holds
 * more than half the most common weekday's rows, so one moved sitting stays out.
 */
export function seriesWeekdays(days: string[]): number[] {
  if (!days.length) return [];
  const count = [0, 0, 0, 0, 0, 0, 0];
  for (const d of days) count[weekdayOf(d)]++;
  const max = Math.max(...count);
  const first = Date.parse(days.reduce((a, b) => (a < b ? a : b)));
  // A short series has not repeated every weekday yet, so its first week counts as the pattern.
  const firstWeek = new Set(
    days.filter((d) => Date.parse(d) - first < 7 * DAY_MS).map(weekdayOf),
  );
  const all = [0, 1, 2, 3, 4, 5, 6];
  const on = all.filter(
    (w) => count[w] * 2 > max || (max <= 2 && firstWeek.has(w)),
  );
  // zen: a short daily series with one day skipped is still daily.
  return on.length === 6 && max <= 2 && all.every((w) => count[w]) ? all : on;
}

/**
 * The next `n` local days after the last of `days` (`YYYY-MM-DD`) that the
 * series repeats on.
 * shortcut: no rule is stored, so an every-second-week series grows weekly.
 */
export function seriesNextDays(days: string[], n: number): string[] {
  const on = seriesWeekdays(days);
  const out: string[] = [];
  if (!on.length) return out;
  let day = days.reduce((a, b) => (a > b ? a : b));
  while (out.length < n) {
    day = dayAfter(day);
    if (on.includes(weekdayOf(day))) out.push(day);
  }
  return out;
}

/**
 * zen: the days a patch drops from and adds to a series, as an RRULE edit would:
 * `byday`, `start`, `until`, `count` and `skip` (EXDATE), from the day `from` on. A day
 * skipped before stays skipped: inside the series only weekdays new to it are
 * added. `days` is sorted. The phone's sheet and the server both count with this.
 */
export function seriesDayChanges(
  days: string[],
  from: string,
  p: Pick<SeriesPatch, "start" | "until" | "count" | "byday" | "skip">,
): { drop: Set<string>; add: string[] } {
  const last = days[days.length - 1];
  const had = seriesWeekdays(days);
  const on = p.byday ?? had;
  const skip = new Set(p.skip);
  const drop = new Set(
    days.filter(
      (d) =>
        d >= from &&
        ((!!p.start && d < p.start) ||
          (!!p.until && d > p.until) ||
          (!!p.byday && !on.includes(weekdayOf(d))) ||
          skip.has(d)),
    ),
  );
  const add: string[] = [];
  if (!on.length) return { drop, add };
  if (p.start && p.start < days[0])
    for (let d = p.start; d < days[0] && add.length <= MAX_SERIES_ROWS; d = dayAfter(d))
      if (on.includes(weekdayOf(d)) && !skip.has(d) && (!p.until || d <= p.until))
        add.push(d);
  // A start past the last sitting begins the pattern again there.
  const next = p.start && p.start > last ? p.start : dayAfter(last);
  const target = p.count ?? (p.start && p.start > last && !p.until ? days.length : undefined);
  if (p.byday)
    for (let d = p.start && p.start > from ? p.start : from; d <= last && (!p.until || d <= p.until); d = dayAfter(d))
      if (on.includes(weekdayOf(d)) && !had.includes(weekdayOf(d)) && !days.includes(d) && !skip.has(d))
        add.push(d);
  let kept = days.filter((d) => !drop.has(d)).length + add.length;
  if (p.until || target)
    for (
      let d = next;
      (!p.until || d <= p.until) &&
      (target === undefined || kept < target) &&
      kept <= MAX_SERIES_ROWS;
      d = dayAfter(d)
    )
      if (on.includes(weekdayOf(d)) && !skip.has(d)) {
        add.push(d);
        kept++;
      }
  if (p.count !== undefined && kept > p.count) {
    const over = [...days.filter((d) => !drop.has(d)), ...add].sort().slice(p.count);
    // Days before `from` are never changed here, so the server keeps them too.
    for (const d of over) if (days.includes(d) && d >= from) drop.add(d);
    return { drop, add: add.filter((d) => !over.includes(d)) };
  }
  return { drop, add };
}
