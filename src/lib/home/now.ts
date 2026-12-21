import { TODAY_TYPES, zonedDate } from "@/core";
import type { Session } from "@/shared";
import { addMinutes } from "date-fns";

/** A session this close to starting shows as next; further out the card shows free time. */
export const NEXT_SOON_MINUTES = 60;

export type NowState =
	| { kind: "run"; session: Session; end: Date; minsLeft: number; progress: number }
	| { kind: "next"; session: Session; start: Date; minsTo: number }
	| { kind: "free"; session: Session; start: Date }
	| { kind: "done"; session: Session; total: number }
	| { kind: "empty" };

/** Clock time, 24 h, of a zoned wall clock. */
export const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

const startOf = (session: Session, tz: string) => zonedDate(session.scheduledStartTime as string, tz);
const endOf = (session: Session, tz: string) => addMinutes(startOf(session, tz), session.durationMinutes);

/** Today's work in start order; protected blocks and unscheduled rows are left out. */
export function workOf(sessions: Session[], tz: string): Session[] {
	return sessions
		.filter((session) => session.scheduledStartTime && TODAY_TYPES.includes(session.type))
		.sort((a, b) => startOf(a, tz).getTime() - startOf(b, tz).getTime());
}

/** A task is finished once it is marked complete or its block has ended. */
export const isFinished = (session: Session, now: Date, tz: string): boolean => !!session.completedAt || endOf(session, tz) <= now;

/** The one answer home gives at `now` (a zoned wall clock): running, next, free until the next task, done or empty. */
export function nowState(sessions: Session[], now: Date, tz: string): NowState {
	const work = workOf(sessions, tz);
	if (work.length === 0) return { kind: "empty" };
	const running = work.filter((session) => startOf(session, tz) <= now && !isFinished(session, now, tz)).at(-1);
	if (running) {
		const start = startOf(running, tz);
		const end = endOf(running, tz);
		const left = end.getTime() - now.getTime();
		return {
			kind: "run",
			session: running,
			end,
			minsLeft: Math.max(0, Math.ceil(left / 60_000)),
			progress: Math.min(1, Math.max(0, (now.getTime() - start.getTime()) / (running.durationMinutes * 60_000))),
		};
	}
	const next = work.find((session) => !isFinished(session, now, tz));
	if (!next) return { kind: "done", session: work[work.length - 1], total: work.length };
	const start = startOf(next, tz);
	const minsTo = Math.ceil((start.getTime() - now.getTime()) / 60_000);
	return minsTo > NEXT_SOON_MINUTES ? { kind: "free", session: next, start } : { kind: "next", session: next, start, minsTo };
}

/** The item home marks "now": the first unfinished sitting in start order that starts after `now`. */
export function upNextId(list: Session[], now: Date, tz: string): string | null {
	return list.find((session) => !session.completedAt && !!session.scheduledStartTime && startOf(session, tz) > now)?.id ?? null;
}
