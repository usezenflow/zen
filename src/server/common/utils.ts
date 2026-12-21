import { fromZonedTime } from "date-fns-tz";

/** UTC instant of `minutes` past local midnight on `dateString` in `timezone`. */
export function minutesToUtc(
  dateString: string,
  minutes: number,
  timezone: string,
): Date {
  const local = new Date(`${dateString}T00:00:00`);
  local.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return fromZonedTime(local, timezone);
}
