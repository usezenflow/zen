import { t } from "@/lib/i18n";
import { type EditFields, SESSION_WINDOW_HOURS } from "@/shared";

/** Edit maths, in minutes since midnight. A sitting starts 06:00 to 23:30. */
export const G = 30;
export const DAY0 = 360;
export const DAY1 = 1440;

export interface Busy {
	start: number;
	end: number;
}

/** First free start at or after `from` on the grid, else the nearest before it, else null. `floor` is the earliest start. */
export function gapOn(busy: Busy[], from: number, len: number, floor = DAY0): number | null {
	const free = (s: number) => s >= Math.max(DAY0, floor) && s + len <= DAY1 && !busy.some((b) => b.start < s + len && s < b.end);
	const at = Math.ceil(from / G) * G;
	for (let s = at; s + len <= DAY1; s += G) if (free(s)) return s;
	for (let s = at - G; s >= DAY0; s -= G) if (free(s)) return s;
	return null;
}

/**
 * The start and length an edit with an end gives a row at `start` lasting `len`. The start stays and the length follows;
 * it moves only when the end is not after it, or a length was said too. "9:30" for a 20:00 row is 21:30, and an end
 * before 06:00 may be the next day's.
 */
export function endAt(f: EditFields & { end: number }, start: number | undefined, len: number): { time: number; len: number } {
	const from = f.time ?? start;
	const sameDay = f.endHalf ? [f.end, f.end + DAY1 / 2] : [f.end];
	const end = from === undefined ? undefined : [...sameDay, ...(f.end < DAY0 ? [f.end + DAY1] : [])].find((m) => m > from);
	if (from !== undefined && end !== undefined && f.len === undefined && f.by === undefined) return { time: from, len: end - from };
	return { time: Math.max(0, (end ?? (from === undefined ? f.end : sameDay[sameDay.length - 1])) - len), len };
}

/** The local day an edit puts a start on that is on `own` now: the day it has when the words allow it, else the first (or latest) one said. */
export function dayFor(f: EditFields, own?: string): string | undefined {
	const from = f.range?.from ?? f.days?.[0];
	if (from === undefined) return undefined;
	const to = f.range?.to ?? from;
	if (own && (f.range ? own >= from && own <= to : f.days?.includes(own))) return own;
	return f.latest ? to : from;
}

/** The start an edit's clock bounds or part of the day give a row at `at`: its own when it fits, "6h" then "tối" is 18:00, else the nearest bound. */
export function clockFor(f: EditFields, at: number, len: number): number {
	if (f.after !== undefined || f.before !== undefined) {
		const lo = f.after ?? 0, hi = f.before || DAY1;
		return at >= lo && at + len <= hi ? at : f.after !== undefined ? lo : Math.max(0, hi - len);
	}
	const hours = (f.windows ?? []).map((w) => SESSION_WINDOW_HOURS[w].map((h) => h * 60));
	if (!hours.length || hours.some(([lo, hi]) => at >= lo && at < hi)) return at;
	const [lo, hi] = hours[0], twin = (at + DAY1 / 2) % DAY1;
	return twin >= lo && twin < hi ? twin : lo;
}

/** A name as a title: "ôn lý" is "Ôn lý". */
export const titled = (name: string) => name.charAt(0).toLocaleUpperCase("vi") + name.slice(1);

/** "90 phút" under two hours, else "2 giờ" or "2 giờ 30 phút". */
export const minsText = (m: number) => {
	if (m < 120 && m % 60) return t("{count} min", { count: m });
	const h = Math.floor(m / 60);
	return m % 60 ? t("{h} hr {m} min", { h, m: m % 60 }) : t("{h} hr", { h });
};

/** "24:00" for midnight, then the hour wraps: 1500 is "01:00". */
export const clock = (m: number) => `${String(m > DAY1 ? Math.floor(m / 60) % 24 : Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_MS = 864e5;
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Days since the epoch of a local `YYYY-MM-DD`. */
export const dayNo = (day: string) => Math.round(utc(day) / DAY_MS);
/** The local day `n` days on. */
export const plusDays = (day: string, n: number) => new Date(utc(day) + n * DAY_MS).toISOString().slice(0, 10);
/** "T2", "CN". */
export const weekdayOf = (day: string) => t(WEEKDAYS[new Date(utc(day)).getUTCDay()]);
/** "16/12". */
export const dmOf = (day: string) => `${Number(day.slice(8))}/${Number(day.slice(5, 7))}`;
/** "T4 16/12". */
export const wdmOf = (day: string) => `${weekdayOf(day)} ${dmOf(day)}`;

/** A place in the week: the local day and the start in minutes. */
export interface Place {
	date: string;
	start: number;
}

/** When a task must be done: the day and the minute, 1440 for the whole day. */
export interface Due {
	date: string;
	at: number;
}

/** A session on a day, as the conflict rules see it. Assignments and holidays are left out: they take no time. */
export interface Row extends Busy {
	id: string;
	title: string;
	/** The local day `YYYY-MM-DD` it starts on. */
	date: string;
	/** Lectures, exams and series sittings are never moved for another task. */
	fixed: boolean;
	/** A series sitting: it stays on its day and has no late slot. */
	series: boolean;
	done: boolean;
	/** Its own deadline, else the exam it prepares for, else none: the least urgent. */
	due: Due | null;
}

export interface Move {
	id: string;
	title: string;
	from: Place;
	to: Place;
}

export interface Choice {
	act: "move" | "keep" | "late";
	label: string;
	moves: Move[];
}

export type ConflictId = "due" | "overlap";

export interface Conflict {
	id: ConflictId;
	line: string;
	choices: Choice[];
}

export interface ConflictCtx {
	/** The local day and the minute of now. */
	today: string;
	now: number;
	/** Questions the user answered with "Giữ". */
	kept?: ReadonlySet<ConflictId>;
	/** The deadline was set in this edit, so a sitting past it asks. */
	asked?: boolean;
}

const dueAbs = (r: Row) => (r.due ? dayNo(r.due.date) * DAY1 + r.due.at : Infinity);
const absOf = (date: string, m: number) => dayNo(date) * DAY1 + m;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * What stands in the way of `self` on its day: a deadline set before it ends, or other sessions. Nothing moves by
 * itself. `rowsOn(day)` lists a day's rows, `self` at its edited place; it is added and dropped by id.
 * The others move, one after the other, when none is fixed and each is due no earlier than `self`; else `self`
 * moves clear of them all. Room is always before the deadline. "Late" is the first gap after the deadline.
 */
export function conflictOf(self: Row, rowsOn: (day: string) => Row[], ctx: ConflictCtx): Conflict | null {
	const moved = new Map<string, Row>();
	const rows = (day: string, skip: string) =>
		[
			...rowsOn(day).filter((r) => r.id !== self.id && !moved.has(r.id)),
			...(self.date === day ? [self] : []),
			...[...moved.values()].filter((r) => r.date === day),
		].filter((r) => r.id !== skip);
	const gap = (day: string, from: number, len: number, id: string) => gapOn(rows(day, id), from, len, day === ctx.today ? ctx.now : DAY0);
	const placeOf = (r: Row, to: Place | null): Move[] | null => (to ? [{ id: r.id, title: r.title, from: { date: r.date, start: r.start }, to }] : null);

	// The nearest room that still makes the deadline: from `from` on, the days after, then the days before.
	const roomFor = (r: Row, date: string, from: number): Place | null => {
		const due = dueAbs(r);
		const len = r.end - r.start;
		const span = r.series ? 0 : 13;
		const fits = (d: string, s: number | null): s is number => s !== null && absOf(d, s + len) <= due;
		for (let n = 0; n <= span; n++) {
			const d = plusDays(date, n);
			const s = gap(d, n ? r.start : from, len, r.id);
			if ((n || (s !== null && s >= from)) && fits(d, s)) return { date: d, start: s };
			if (absOf(d, 0) > due) break;
		}
		for (let d = date; d >= ctx.today && !r.series; d = plusDays(d, -1)) {
			const s = gap(d, r.start, len, r.id);
			if (fits(d, s)) return { date: d, start: s };
		}
		return null;
	};
	// The first room once the deadline has passed.
	const roomLate = (r: Row): Place | null => {
		if (!r.due || r.series) return null;
		const len = r.end - r.start;
		for (let n = 0; n < 14; n++) {
			const d = plusDays(r.due.date, n);
			const from = n ? r.start : r.due.at;
			const s = from < DAY1 ? gap(d, from, len, r.id) : null;
			if (s !== null && absOf(d, s) >= absOf(r.due.date, r.due.at)) return { date: d, start: s };
		}
		return null;
	};
	// Each one after the last, so they do not land on each other. Null when one has no room.
	const moveAll = (list: Row[], from: number): Move[] | null => {
		const moves: Move[] = [];
		for (const o of list) {
			const m = placeOf(o, roomFor(o, self.date, from));
			if (!m) {
				moved.clear();
				return null;
			}
			moved.set(o.id, { ...o, date: m[0].to.date, start: m[0].to.start, end: m[0].to.start + o.end - o.start });
			moves.push(m[0]);
		}
		moved.clear();
		return moves;
	};

	const own = () => placeOf(self, roomFor(self, self.date, self.start));
	const dayTag = (d: string) => (dayNo(d) - dayNo(ctx.today) < 7 ? weekdayOf(d) : dmOf(d));
	const ask = (id: ConflictId, line: string, moves: Move[] | null, late?: Place | null): Conflict => {
		const choices: Choice[] = [];
		if (moves) choices.push({ act: "move", label: t("Reschedule it"), moves });
		choices.push({ act: "keep", label: t("Keep"), moves: [] });
		if (late)
			choices.push({
				act: "late",
				label: t("Late {when}", { when: late.date === self.date ? clock(late.start) : dayTag(late.date) }),
				moves: placeOf(self, late) ?? [],
			});
		return { id, line, choices };
	};

	if (ctx.asked && !ctx.kept?.has("due") && self.due && absOf(self.date, self.end) > dueAbs(self)) {
		return ask("due", t("Past deadline {day}", { day: wdmOf(self.due.date) }), own());
	}
	if (ctx.kept?.has("overlap")) return null;
	const list = rows(self.date, self.id)
		.filter((r) => r.start < self.end && r.end > self.start && !r.done)
		.sort((a, b) => a.start - b.start);
	if (!list.length) return null;
	const stuck = list.some((r) => r.fixed);
	// The others move when every one of them is free and can wait at least as long as this one. Else this one moves, clear of them all.
	// An appointment stays put and the plans around it move; a plan in an appointment's way moves itself.
	const moves = self.fixed && !stuck ? moveAll(list, self.end) : (!stuck && list.every((r) => dueAbs(r) >= dueAbs(self)) && moveAll(list, self.end)) || own();
	const line = list.length > 1 ? t("Overlaps {count} tasks", { count: list.length }) : t("Overlaps {title}", { title: lower(list[0].title) });
	return ask("overlap", line, moves, stuck && moves ? null : roomLate(self));
}
