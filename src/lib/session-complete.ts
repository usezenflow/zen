import { zonedDate } from "@/core";
import type { Session } from "@/shared";
import { differenceInCalendarDays } from "date-fns";

/**
 * Open to mark done at any time until one calendar day after it ends,
 * in the user's timezone. `now` is a real instant.
 */
export function isCompletable(session: Pick<Session, "scheduledStartTime" | "durationMinutes">, now: Date, tz: string): boolean {
	if (!session.scheduledStartTime) return false;
	const startMs = Date.parse(session.scheduledStartTime);
	const endDay = zonedDate(new Date(startMs + session.durationMinutes * 60_000), tz);
	return differenceInCalendarDays(zonedDate(now, tz), endDay) <= 1;
}

/** Undone and past its tick window: the check is locked. */
export function isClosed(session: Pick<Session, "scheduledStartTime" | "durationMinutes" | "completedAt">, now: Date, tz: string): boolean {
	return !session.completedAt && !isCompletable(session, now, tz);
}
