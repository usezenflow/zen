import { zonedDate, zonedWallClockToUtc } from "@/core";
import type { Session } from "@/shared";
import { format } from "date-fns";
import { clock, DAY1, type Due, dayNo, dmOf, type Move, type Place, type Row, weekdayOf } from "@/lib/home/edit";
import { isDueMark, kindOf } from "@/lib/home/kind";

const dayOf = (d: Date) => format(d, "yyyy-MM-dd");
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

/** A deadline instant as a day and a minute; 23:59 is the end of the day. */
export function dueOfIso(iso: string | number, tz: string): Due {
	const d = zonedDate(new Date(iso).toISOString(), tz);
	const at = minutesOf(d);
	return { date: dayOf(d), at: at >= DAY1 - 1 ? DAY1 : at };
}

/**
 * A session as the conflict rules see it. Null without a time, and for due dates and holidays, which take none.
 * Its deadline is its own, else the exam it prepares for (`exams` by id).
 */
export function rowOf(s: Session, tz: string, exams: ReadonlyMap<string, Session>): Row | null {
	const kind = kindOf(s);
	if (!s.scheduledStartTime || isDueMark(s) || kind === "hol") return null;
	const start = zonedDate(s.scheduledStartTime, tz);
	const exam = s.prepForSessionId ? exams.get(s.prepForSessionId) : undefined;
	const due = s.deadline ?? exam?.scheduledStartTime;
	return {
		id: s.id,
		title: s.title,
		date: dayOf(start),
		start: minutesOf(start),
		end: minutesOf(start) + s.durationMinutes,
		fixed: s.type === "DND" || kind === "lec" || kind === "exam" || !!s.seriesId,
		series: !!s.seriesId,
		done: !!s.completedAt,
		due: due ? dueOfIso(due, tz) : null,
	};
}

/** Every row of `sessions`. */
export function rowsOf(sessions: Session[], tz: string): Row[] {
	const exams = new Map(sessions.filter((s) => s.type === "EXAM").map((s) => [s.id, s]));
	return sessions.flatMap((s) => rowOf(s, tz, exams) ?? []);
}

/** The instant of a place: its day and start minute in the user's zone. */
export function placeIso(p: Place, tz: string): string {
	const [y, m, d] = p.date.split("-").map(Number);
	return zonedWallClockToUtc(new Date(y, m - 1, d, 0, p.start), tz).toISOString();
}

/** "21:30" and "22:00", with the day on both when it changes: "T2 21:30", "6/1 20:00". */
export function moveTimes(m: Move, today: string): { from: string; to: string } {
	const tag = (d: string) => (dayNo(d) - dayNo(today) < 7 ? weekdayOf(d) : dmOf(d));
	const same = m.from.date === m.to.date;
	const at = (p: Place) => `${same ? "" : `${tag(p.date)} `}${clock(p.start)}`;
	return { from: at(m.from), to: at(m.to) };
}
