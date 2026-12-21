import { fromZonedTime } from "date-fns-tz";
import {
  addDaysStr,
  DAY_MS,
  isoWeekday,
  localDateStr,
} from "../../scheduler/time";
import type { TermId, ResolvedSemester, CalendarMonth } from "./types";

/**
 * DLU academic-calendar math.
 *
 * These values are **request parameters**, not scheduling inputs: the student
 * portal's timetable and exam endpoints are addressed by
 * `(academicYear, semester[, tuan])` — academic year, term, ISO week — and
 * there is no "give me everything current" call. So before a watcher can fetch
 * anything it has to work out which term "now" falls in, and — for the
 * timetable — which weeks that term spans.
 *
 * Pure: `now` is always a parameter, the timezone is always explicit (the
 * server does not run in `Asia/Ho_Chi_Minh`, so the host clock's month is not
 * the university's month around midnight at the turn of a term).
 */

/** Calendar year/month (1–12) of an instant in the given IANA timezone. */
function yearMonthIn(now: Date, tz: string): { year: number; month: number } {
  const [year, month] = localDateStr(now, tz).split("-").map(Number);
  return { year, month };
}

/** `'YYYY-MM-DD'` of the Monday opening the ISO week that holds `dateStr`. */
function isoWeekStartStr(dateStr: string): string {
  return addDaysStr(dateStr, 1 - isoWeekday(dateStr));
}

/** The instant a `'YYYY-MM-DD'` wall-clock day starts in timezone `tz`. */
function dayStartIn(dateStr: string, tz: string): Date {
  return fromZonedTime(`${dateStr}T00:00:00.000`, tz);
}

/** Opening-week and stop day of a term, as `[yearOffset, 'MM-DD']` from its academic year's start year. */
type MonthDay = [yearOffset: number, mmdd: string];

/**
 * DLU's term calendar. A term opens on the Monday of the week holding its
 * anchor day, runs through its stop day, and lets exams start at `examsFrom`.
 */
const TERM_RULES: readonly {
  semester: TermId;
  anchor: MonthDay;
  stop: MonthDay;
  examsFrom: MonthDay;
}[] = [
  {
    semester: "HK01",
    anchor: [0, "08-01"],
    stop: [1, "01-15"],
    examsFrom: [0, "10-01"],
  },
  {
    semester: "HK02",
    anchor: [1, "01-01"],
    stop: [1, "06-15"],
    examsFrom: [1, "03-01"],
  },
  {
    semester: "HK03",
    anchor: [1, "06-01"],
    stop: [1, "07-31"],
    examsFrom: [1, "06-01"],
  },
];

/** Sync starts this many days before a term's opening Monday. */
const SYNC_LEAD_DAYS = 14;

/** `'YYYY-MM-DD'` of `[yearOffset, 'MM-DD']` counted from `startYear`. */
function datedIn(startYear: number, [offset, mmdd]: MonthDay): string {
  return `${startYear + offset}-${mmdd}`;
}

/**
 * Every term whose sync window holds `now` in timezone `tz`: from
 * {@link SYNC_LEAD_DAYS} before its opening Monday through its stop day, both
 * inclusive. Late December and January return HK01 and HK02; early June
 * returns HK02 and HK03. Exams are fetched only from `examsFrom`.
 */
export function activeTerms(now: Date, tz: string): ResolvedSemester[] {
  const today = localDateStr(now, tz);
  const year = Number(today.slice(0, 4));
  const terms: ResolvedSemester[] = [];
  for (let startYear = year - 2; startYear <= year; startYear++) {
    for (const rule of TERM_RULES) {
      const opens = isoWeekStartStr(datedIn(startYear, rule.anchor));
      const stop = datedIn(startYear, rule.stop);
      // Plain string comparison: 'YYYY-MM-DD' sorts chronologically.
      if (today < addDaysStr(opens, -SYNC_LEAD_DAYS) || today > stop) continue;
      terms.push({
        academicYear: `${startYear}-${startYear + 1}`,
        semester: rule.semester,
        startDate: dayStartIn(opens, tz),
        endDate: new Date(dayStartIn(addDaysStr(stop, 1), tz).getTime() - 1),
        examsFrom: dayStartIn(datedIn(startYear, rule.examsFrom), tz),
      });
    }
  }
  return terms;
}

/**
 * ISO-8601 week number (1–53) of a `'YYYY-MM-DD'` day.
 *
 * Standard ISO rule: the week a date belongs to is the week containing that
 * week's Thursday, and week 1 is the week containing 4 January. Computed with
 * pure `Date.UTC` arithmetic, so no DST or host-tz effects can leak in.
 */
function isoWeekOfStr(dateStr: string): number {
  const [year, month, day] = dateStr.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1, day));

  // Shift to the Thursday of this ISO week (Sunday counts as weekday 7).
  const weekday = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  d.setUTCDate(d.getUTCDate() + 4 - weekday);

  // Week 1 is the week holding 1 January of the Thursday's year.
  const jan1 = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - jan1) / DAY_MS + 1) / 7);
}

/**
 * ISO week bounds and `tuan` number for a week opening on `mondayStr` (`YYYY-MM-DD`) in `tz`.
 */
export function isoWeekWindow(
  mondayStr: string,
  tz: string,
): { monday: string; week: number; from: Date; to: Date } {
  const monday = isoWeekStartStr(mondayStr);
  return {
    monday,
    week: isoWeekOfStr(monday),
    from: dayStartIn(monday, tz),
    to: new Date(dayStartIn(addDaysStr(monday, 7), tz).getTime() - 1),
  };
}

/**
 * Every week `{ monday, week, from, to }` covering `[from, to]` in timezone `tz`, in calendar order.
 */
export function isoWeekMondaysBetween(
  from: Date,
  to: Date,
  tz: string,
): Array<{ monday: string; week: number; from: Date; to: Date }> {
  const last = localDateStr(to, tz);
  const weeks: Array<{ monday: string; week: number; from: Date; to: Date }> =
    [];
  for (
    let monday = isoWeekStartStr(localDateStr(from, tz));
    monday <= last;
    monday = addDaysStr(monday, 7)
  ) {
    weeks.push(isoWeekWindow(monday, tz));
  }
  return weeks;
}

/**
 * Start (`00:00:00.000` on the 1st) and end (last millisecond of the month) for `(year, month)` in `tz`.
 */
export function monthWindow(
  year: number,
  month: number,
  tz: string,
): { from: Date; to: Date } {
  const pad = (n: number) => String(n).padStart(2, "0");
  const following =
    month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  const from = dayStartIn(`${year}-${pad(month)}-01`, tz);
  const to = new Date(
    dayStartIn(`${following.year}-${pad(following.month)}-01`, tz).getTime() -
      1,
  );
  return { from, to };
}

/**
 * The calendar month `now` falls in, in timezone `tz`, plus the `count - 1`
 * months that follow it.
 *
 * The LMS watcher fetches two: a quiz that opens on the 30th and closes on the
 * 2nd is a lone `open` event in one month's response and a complete
 * open/close pair in the next, so one month alone would silently drop it (see
 * `parse-lms.ts`). The timezone matters for the same reason it does in
 * `activeTerms` — around midnight at a month boundary the server's month
 * and the university's month are different months.
 */
export function monthsFrom(
  now: Date,
  tz: string,
  count: number,
): CalendarMonth[] {
  const { year, month } = yearMonthIn(now, tz);
  const months: CalendarMonth[] = [];
  for (let i = 0; i < count; i++) {
    // Month indices are 1-based, so shift to 0-based for the divmod and back.
    const zeroBased = month - 1 + i;
    months.push({
      year: year + Math.floor(zeroBased / 12),
      month: (zeroBased % 12) + 1,
    });
  }
  return months;
}

/**
 * The instants the LMS watcher's `count` months cover, plus a `scope` naming
 * them — the window one Moodle walk speaks for (issue #56).
 *
 * `from` is 00:00 on the 1st of the first month and `to` the last millisecond
 * of the last, both in `tz`. The occurrence cache scopes a course's view to
 * exactly this range, and a cache-served pass reconciles over the tail of it,
 * so it must match the materializer's LMS reconcile window to the millisecond.
 */
export function monthsWindow(
  now: Date,
  tz: string,
  count: number,
): { from: Date; to: Date; scope: string } {
  const months = monthsFrom(now, tz, count);
  const first = months[0];
  const last = months[months.length - 1];
  const pad = (n: number) => String(n).padStart(2, "0");
  const following =
    last.month === 12
      ? { year: last.year + 1, month: 1 }
      : { year: last.year, month: last.month + 1 };
  const from = fromZonedTime(
    `${first.year}-${pad(first.month)}-01T00:00:00.000`,
    tz,
  );
  const to = new Date(
    fromZonedTime(
      `${following.year}-${pad(following.month)}-01T00:00:00.000`,
      tz,
    ).getTime() - 1,
  );
  const scope = `lms:${months.map((m) => `${m.year}-${pad(m.month)}`).join(",")}`;
  return { from, to, scope };
}
