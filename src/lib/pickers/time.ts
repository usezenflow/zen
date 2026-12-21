import { SLOT_MINUTES } from "@/shared";
import { addDays, isBefore, isSameDay, startOfDay } from "date-fns";

/** Longest task total: 40 h, split into sittings at create time. */
export const DURATION_TOTAL_MAX = 2400;
/** Duration wheel: hours 0 to 40, minutes in half hours. Durations are positive multiples of 30. */

/** Wheel position to minutes. Never below one slot: 0 h 0 min reads as 30. */

/** Minutes to wheel position, rounded to the nearest slot and clamped to the wheel. */

/** Last pickable minute of a day, 23:30. */
export const DAY_END = 24 * 60 - SLOT_MINUTES;

/** Round a minute of day to the nearest slot and keep it in `[min, DAY_END]`. */
function clampMinute(minute: number, min = 0): number {
	const snapped = Math.round(minute / SLOT_MINUTES) * SLOT_MINUTES;
	return Math.min(DAY_END, Math.max(min, snapped));
}

/**
 * First pickable minute of `day`. Any day after today starts at 00:00; today starts
 * at the next slot at or after `now`. Past today the result exceeds `DAY_END`.
 */
export function earliestMinute(day: Date, now: Date): number {
	if (!isSameDay(day, now)) return 0;
	const m = now.getHours() * 60 + now.getMinutes();
	return Math.ceil(m / SLOT_MINUTES) * SLOT_MINUTES;
}

/** A day is dimmed when it is before today, or today has no time left. */
export function isDayDisabled(day: Date, now: Date): boolean {
	if (isBefore(startOfDay(day), startOfDay(now))) return true;
	return earliestMinute(day, now) > DAY_END;
}

/** One step of the 30 minute stepper, kept inside `[min, DAY_END]`. */
export function stepMinute(minute: number, delta: number, min: number): number {
	return clampMinute(minute + delta * SLOT_MINUTES, min);
}

/** `day` at `minute` past midnight, in the same wall clock. */

/** The four quick days above the month grid, each strictly after today's start. */

/** A deadline may fall at most this many days from today. */
const DEADLINE_HORIZON_DAYS = 30;

/** The last day a deadline can take: `DEADLINE_HORIZON_DAYS` after today. */
export function deadlineCap(now: Date): Date {
	return addDays(startOfDay(now), DEADLINE_HORIZON_DAYS);
}
