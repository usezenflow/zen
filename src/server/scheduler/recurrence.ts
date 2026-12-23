import { RRule } from "rrule";
import { fromZonedTime, toZonedTime } from "date-fns-tz";

/**
 * Expand an RRULE into the occurrence start instants in `[rangeStart, rangeEnd)`.
 *
 * Pure — no I/O, no clock. `dtstart` is the real UTC instant of the first
 * candidate; `rrule` is the bare `RRULE:` line (no `DTSTART`). Occurrences are
 * computed on the wall clock of `timezone`, so a weekly 09:00 block stays at
 * 09:00 across DST changes. zen: an `EXDATE=YYYYMMDD,…` part names local days left out.
 */
export function expandRrule(
  rrule: string,
  dtstart: Date,
  rangeStart: Date,
  rangeEnd: Date,
  timezone: string,
): Date[] {
  // Anchor the rule at the wall-clock of `dtstart` in the user's zone, encoded
  // into a naive (UTC-fields-are-wall-clock) Date so `rrule` — which is
  // timezone-blind — walks the right calendar days and times.
  const skip = new Set(/EXDATE=([\d,]+)/i.exec(rrule)?.[1].split(","));
  const bare = rrule.split(";").filter((part) => !/^EXDATE=/i.test(part)).join(";");
  const rule = new RRule({
    ...parseRule(bare, timezone),
    dtstart: toNaive(dtstart, timezone),
  });

  // Widen the query window by a day on each side so an occurrence near the
  // boundary isn't dropped by the naive/real offset before the exact filter.
  const DAY_MS = 24 * 60 * 60 * 1000;
  const naiveOccurrences = rule.between(
    new Date(toNaive(rangeStart, timezone).getTime() - DAY_MS),
    new Date(toNaive(rangeEnd, timezone).getTime() + DAY_MS),
    true,
  );

  return naiveOccurrences
    .filter((occ) => !skip.has(occ.toISOString().slice(0, 10).replace(/-/g, "")))
    .map((occ) => fromNaive(occ, timezone))
    .filter(
      (d) =>
        d.getTime() >= rangeStart.getTime() && d.getTime() < rangeEnd.getTime(),
    )
    .sort((a, b) => a.getTime() - b.getTime());
}

/**
 * `RRule.parseString` with `UNTIL` read as wall-clock. A `UNTIL` stamped in UTC
 * (`Z`) is converted to the zone here.
 */
function parseRule(rrule: string, timezone: string) {
  const options = RRule.parseString(rrule);
  if (options.until && /UNTIL=\d{8}T\d{6}Z/i.test(rrule))
    options.until = toNaive(options.until, timezone);
  return options;
}

/** Real instant → naive Date whose UTC fields hold its `timezone` wall-clock. */
function toNaive(date: Date, timezone: string): Date {
  const z = toZonedTime(date, timezone);
  return new Date(
    Date.UTC(
      z.getFullYear(),
      z.getMonth(),
      z.getDate(),
      z.getHours(),
      z.getMinutes(),
      z.getSeconds(),
      z.getMilliseconds(),
    ),
  );
}

/** Naive Date (UTC fields = wall-clock) → the real instant in `timezone`. */
function fromNaive(naive: Date, timezone: string): Date {
  return fromZonedTime(naiveWall(naive), timezone);
}

/** Naive Date → `YYYY-MM-DDTHH:MM:SS.mmm` from its UTC fields. */
function naiveWall(naive: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return (
    `${p(naive.getUTCFullYear(), 4)}-${p(naive.getUTCMonth() + 1)}-${p(naive.getUTCDate())}` +
    `T${p(naive.getUTCHours())}:${p(naive.getUTCMinutes())}:${p(naive.getUTCSeconds())}.${p(naive.getUTCMilliseconds(), 3)}`
  );
}
