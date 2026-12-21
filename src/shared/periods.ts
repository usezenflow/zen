// DLU teaching periods ("tiết"), 50 minutes each. Breaks: 20 minutes after period 2, 10 after periods 6, 8 and 10.

/** A raw wall-clock span in minutes from midnight; `endMin` is exclusive and not snapped to any grid. */
export interface PeriodSpan {
  startMin: number;
  endMin: number;
}

const hm = (hours: number, minutes: number) => hours * 60 + minutes;

/** Start minute of day of each period, 1 to 14. */
export const PERIODS: Readonly<Record<number, number>> = {
  1: hm(7, 30),
  2: hm(8, 20),
  3: hm(9, 30),
  4: hm(10, 20),
  5: hm(11, 10),
  6: hm(12, 0),
  7: hm(13, 0),
  8: hm(13, 50),
  9: hm(14, 50),
  10: hm(15, 40),
  11: hm(16, 40),
  12: hm(17, 30),
  13: hm(18, 20),
  14: hm(19, 10),
};
const PERIOD_MINUTES = 50;

/**
 * Span of `count` periods from `first`, breaks included, or null when the span leaves 1 to 14.
 * Duration is `endMin - startMin`.
 */
export function periodsToWallClock(first: number, count: number): PeriodSpan | null {
  if (!Number.isInteger(first) || !Number.isInteger(count) || count < 1) return null;
  const start = PERIODS[first];
  const last = PERIODS[first + count - 1];
  if (start === undefined || last === undefined) return null;
  return { startMin: start, endMin: last + PERIOD_MINUTES };
}
