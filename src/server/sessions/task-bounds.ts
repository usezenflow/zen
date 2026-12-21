import { BadRequestException } from "../nest";
import { allowedRanges, type Clock, type SessionWindow } from "@/shared";
import { SCAN_CAP_DAYS } from "../scheduler/constants";
import { DAY_MS } from "../scheduler/time";

/** A user-set deadline may be at most `SCAN_CAP_DAYS` out. Synced deadlines skip this. */
export function assertDeadlineWithinCap(deadline: Date, now: Date): void {
  if (deadline.getTime() > now.getTime() + SCAN_CAP_DAYS * DAY_MS) {
    throw new BadRequestException("Pick a deadline within 4 months");
  }
}

/** Rejects a sitting longer than the longest allowed part of the day. */
export function assertTaskBounds(b: {
  windows?: SessionWindow[];
  clocks?: Clock[] | null;
  durationMinutes: number;
}): void {
  const ranges = allowedRanges(b.windows ?? [], b.clocks ?? []);
  const longest = Math.max(0, ...ranges.map(([lo, hi]) => hi - lo));
  if (ranges.length && b.durationMinutes > longest) {
    throw new BadRequestException(
      "Too long for that part of the day\nRemove the time of day or shorten it.",
    );
  }
}
