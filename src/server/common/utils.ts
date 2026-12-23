import { fromZonedTime } from "date-fns-tz";

let rested = -Infinity;

/** Lets the screen paint and touches land once work has held the JS thread for 8 ms: awaits alone never do, they are microtasks. */
export async function breathe(): Promise<void> {
  if (performance.now() - rested < 8) return;
  await new Promise((r) => setTimeout(r, 0));
  rested = performance.now();
}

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
