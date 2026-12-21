export const MS_PER_MINUTE = 60_000;
export const DAY_MS = 24 * 60 * MS_PER_MINUTE;

import type { Interval } from "./types";

const dateFormatters = new Map<string, Intl.DateTimeFormat>();
const minuteFormatters = new Map<string, Intl.DateTimeFormat>();

function formatter(
  cache: Map<string, Intl.DateTimeFormat>,
  tz: string,
  locale: string,
  opts: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  let f = cache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { timeZone: tz, ...opts });
    cache.set(tz, f);
  }
  return f;
}

/** `YYYY-MM-DD` of an instant in `timezone`. */
export function localDateStr(date: Date, timezone: string): string {
  return formatter(dateFormatters, timezone, "en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Wall-clock minutes since local midnight (0..1439) in `timezone`. */
export function localMinutesOfDay(date: Date, timezone: string): number {
  const parts = formatter(minuteFormatters, timezone, "en-GB", {
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return (n("hour") % 24) * 60 + n("minute");
}

/** Advances a `YYYY-MM-DD` by `n` days (DST-safe UTC math). */
export function addDaysStr(dateStr: string, n: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** ISO weekday of a `YYYY-MM-DD`: 1 Monday to 7 Sunday. */
export function isoWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
}

/** Nearest slot boundary; a 15 minute remainder rounds up. */

/** True when `[start, end)` overlaps any interval. */
export function overlapsAny(
  busy: Interval[],
  start: number,
  end: number,
): boolean {
  return busy.some((b) => start < b.end && end > b.start);
}
