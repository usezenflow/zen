import { zonedDate, zonedWallClockToUtc } from "@/core";
import { chunkMinutes, MAX_EDIT_MINUTES, MAX_SITTING_MINUTES, type Session, type SessionWindow } from "@/shared";
import { addDays, addMinutes, isSameDay, startOfDay, startOfWeek } from "date-fns";
import { durationLabel } from "./duration-label";
import { format, t, weekdayShort } from "./i18n";
import { DURATION_TOTAL_MAX } from "./pickers/time";

/** Time of day: part 0 is any time; the rest map to one window each, the picker's multi-select. */
export const DAY_PARTS: (SessionWindow | null)[] = [null, "MORNING", "NOON", "AFTERNOON", "NIGHT", "MIDNIGHT"];

const PART_OF: Partial<Record<SessionWindow, number>> = {
	EARLY_MORNING: 1,
	MORNING: 1,
	NOON: 2,
	AFTERNOON: 3,
	NIGHT: 4,
	MIDNIGHT: 5,
};

/** The parts saved windows show as, distinct and in order. `[0]` (any time) when none. */
export const partsOf = (ws: SessionWindow[] | null | undefined): number[] => {
	const parts = [...new Set((ws ?? []).map((w) => PART_OF[w] ?? 0))].filter((p) => p > 0).sort((a, b) => a - b);
	return parts.length ? parts : [0];
};

/** "Any time" stands alone, a part toggles, and one part always stays on. */
export function togglePart(parts: number[], p: number): number[] {
	if (p === 0) return [0];
	const rest = parts.filter((x) => x !== 0);
	const next = rest.includes(p) ? rest.filter((x) => x !== p) : [...rest, p].sort((a, b) => a - b);
	return next.length ? next : [0];
}

/** The windows a part selection saves. "Any time" saves none. */
export const windowsOfParts = (parts: number[]): SessionWindow[] => parts.flatMap((p) => DAY_PARTS[p] ?? []);

/** The windows a tap on part `p` saves, or null when the tap changes nothing (the same single part again). */
export function windowsAfterTap(parts: number[], p: number): SessionWindow[] | null {
	const next = togglePart(parts, p);
	return next.join() === parts.join() ? null : windowsOfParts(next);
}

/** The time-of-day word of a sentence, index as in `partsOf`. */
export const PART_WORD = ["Any time of day", "In the morning", "At noon", "In the afternoon", "In the evening", "At night"];
/** Short part names, index as in `partsOf`. */
export const PART_NAME = ["Any time", "Morning", "Noon", "Afternoon", "Evening", "Night"];

/** Lower-case short names of the parts, joined: "morning/evening" ("sáng/tối"). */
export const partNamesOf = (parts: number[]): string => parts.map((p) => t(PART_NAME[p]).toLowerCase()).join("/");

/** One part as its phrase; several as "In the morning/evening" ("buổi sáng/tối"). */
export function partLabel(parts: number[]): string {
	return parts.length > 1 ? t("In the {parts}", { parts: partNamesOf(parts) }) : t(PART_WORD[parts[0]]);
}

/** The local day a `YYYY-MM-DD` key names, at midnight. */
export const dayOfKey = (key: string): Date => {
	const [y, m, d] = key.split("-").map(Number);
	return new Date(y, m - 1, d);
};

/** A not-before preset: any time, today, tomorrow or next week. */
export type NotBeforeChoice = "any" | "today" | "tomorrow" | "nextWeek";
/** The not-before presets in menu order. */
export const NOT_BEFORE_CHOICES: NotBeforeChoice[] = ["any", "today", "tomorrow", "nextWeek"];

/** The local midnight a choice starts at, from the wall-clock `now`. Null for any time. */
function midnightOf(choice: NotBeforeChoice, now: Date): Date | null {
	const today = startOfDay(now);
	if (choice === "today") return today;
	if (choice === "tomorrow") return addDays(today, 1);
	if (choice === "nextWeek") return addDays(startOfWeek(now, { weekStartsOn: 1 }), 7);
	return null;
}

/** The ISO instant a not-before choice stores, in the user's zone. Null for any time. */
export function notBeforeOf(choice: NotBeforeChoice, now: Date, tz: string): string | null {
	const at = midnightOf(choice, now);
	return at ? zonedWallClockToUtc(at, tz).toISOString() : null;
}

/** The choice a stored not-before matches. One set by hand matches none and shows as any time. */
export function notBeforeChoice(iso: string | null | undefined, now: Date, tz: string): NotBeforeChoice {
	if (!iso) return "any";
	const at = zonedDate(iso, tz).getTime();
	return (["today", "tomorrow", "nextWeek"] as const).find((c) => midnightOf(c, now)?.getTime() === at) ?? "any";
}

/** The first day a pick may use: today, or the not-before day when that is later. */
const floorDay = (now: Date, earliest: Date | null) => startOfDay(earliest && startOfDay(earliest) > startOfDay(now) ? earliest : now);

/** Days around `value`: the day before it and its neighbours, `count` in all. None falls before the floor. */
export function dayWindow(value: Date, now: Date, count = 4, earliest: Date | null = null): Date[] {
	const first = Math.max(addDays(startOfDay(value), -1).getTime(), floorDay(now, earliest).getTime());
	return Array.from({ length: count }, (_, i) => addDays(new Date(first), i));
}

/** The horizontal day strip of the custom picker: `count` days from the floor, so no past day shows. */
export function dayStrip(now: Date, earliest: Date | null, count = 21): Date[] {
	const first = floorDay(now, earliest);
	return Array.from({ length: count }, (_, i) => addDays(first, i));
}

/** Why a day is off its bounds: after the deadline, or before the earliest start. Null when in range. */
export function dayOutside(day: Date, earliest: Date | null, deadline: Date | null): "early" | "late" | null {
	const d = startOfDay(day).getTime();
	if (deadline && d > startOfDay(deadline).getTime()) return "late";
	if (earliest && d < startOfDay(earliest).getTime()) return "early";
	return null;
}

/** A link as the place of a session: http or https. */
export const isLink = (text: string | null | undefined): boolean => !!text && /^https?:\/\//i.test(text.trim());

/** The host of a link without `www.`: `https://meet.dlu.edu.vn/kttm-02` is `meet.dlu.edu.vn`. */
export const linkHostOf = (text: string): string => {
	try {
		return new URL(text.trim()).host.replace(/^www\./, "");
	} catch {
		return text.trim();
	}
};

/** Minutes past midnight of a wall-clock date. */
export const minutesOf = (d: Date): number => d.getHours() * 60 + d.getMinutes();

/** A wall-clock date on `day` at `minutes` past its midnight. Minutes past 24 h roll into the next day. */
export const onDay = (day: Date, minutes: number): Date => new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(minutes / 60), minutes % 60);

/** One preset: the value it sets, its label, and a caption that says what it is for. */
export interface Quick<V> {
	value: V;
	label: string;
	caption?: string;
	/** A line under the pill that flags the value, e.g. a day past the deadline. */
	warn?: string;
	/** A small line under the caption, e.g. the sittings a length becomes. */
	hint?: string;
}

/** Task totals, spaced. A saved sitting offers only up to `MAX_EDIT_MINUTES`. */
const TOTAL_PRESETS: [number, string][] = [
	[30, "Blitz"],
	[60, "Just enough"],
	[120, "Grind"],
	[240, "Deep work"],
	[480, "Whole day"],
	[960, "Whole week"],
	[DURATION_TOTAL_MAX, "Big project"],
];

/** Length presets: a create-review total (up to 40 h) or one saved sitting (up to 4 h). */
export const durationQuicks = (total: boolean): Quick<number>[] =>
	TOTAL_PRESETS.filter(([minutes]) => total || minutes <= MAX_EDIT_MINUTES).map(([minutes, caption]) => ({
		value: minutes,
		label: durationLabel(minutes),
		caption: t(caption),
		hint: sittingHint(minutes),
	}));

/** Sittings a total splits into, or null when it fits one sitting. */
export const sittingsOf = (minutes: number): number | null => (minutes > MAX_SITTING_MINUTES ? chunkMinutes(minutes).length : null);

/** What a length becomes: "One sitting, 60 min" or "3 sittings, about 80 min", the average sitting. */
export const sittingHint = (minutes: number): string => {
	const n = sittingsOf(minutes);
	if (!n) return t("One session, {avg} min", { avg: minutes });
	return t("{n} sessions, about {avg} min", { n, avg: Math.round(minutes / n) });
};

/** Start times by part of the day: the label names the part, the caption is its clock time. */
const PART_STARTS: [string, number][] = [
	["Early", 6 * 60],
	["Morning", 9 * 60],
	["Noon", 12 * 60],
	["Afternoon", 15 * 60],
	["Evening", 19 * 60],
	["Night", 0],
];

/** Start-time presets by part of the day: the label names the part, the caption its clock time. */
export const partQuicks = (): Quick<number>[] =>
	PART_STARTS.map(([name, minutes]) => ({ value: minutes, label: t(name), caption: `${Math.floor(minutes / 60)}:00` }));

/** Start of a sitting in ms; an unscheduled one sorts last. */
const startOfSitting = (session: Pick<Session, "scheduledStartTime">) =>
	session.scheduledStartTime ? Date.parse(session.scheduledStartTime) : Number.MAX_SAFE_INTEGER;

/** The sittings of one prep in start order, and the ids from `id` on: what "this and the later ones" removes. */
export function sittingsFrom(sittings: Pick<Session, "id" | "scheduledStartTime">[], id: string): { all: string[]; following: string[] } {
	const all = [...sittings].sort((a, b) => startOfSitting(a) - startOfSitting(b)).map((session) => session.id);
	return { all, following: all.slice(Math.max(0, all.indexOf(id))) };
}

/** The fixed sessions a prep task can prepare for. */
export const PREP_TARGET_TYPES: Session["type"][] = ["LECTURE", "EXAM", "ASSIGNMENT"];

/** Upcoming targets a prep task can prepare for, soonest first, at most `limit`. */
export function prepTargets(sessions: Session[], now: Date, limit = 8): Session[] {
	return sessions
		.filter(
			(session) => PREP_TARGET_TYPES.includes(session.type) && !!session.scheduledStartTime && new Date(session.scheduledStartTime).getTime() >= now.getTime(),
		)
		.sort((a, b) => new Date(a.scheduledStartTime ?? 0).getTime() - new Date(b.scheduledStartTime ?? 0).getTime())
		.slice(0, limit);
}

/** Prep sittings done and in all: a sitting is done once it ends before `now`. */
export function prepProgress(sittings: Pick<Session, "scheduledStartTime" | "durationMinutes">[], now: Date) {
	const done = sittings.filter(
		(session) => !!session.scheduledStartTime && addMinutes(new Date(session.scheduledStartTime), session.durationMinutes).getTime() <= now.getTime(),
	);
	return { done: done.length, total: sittings.length };
}

/** A holiday, or a block that starts at midnight and runs whole days. */
export const isAllDay = (type: string, start: Date, durationMinutes: number): boolean =>
	type === "HOLIDAY" || (minutesOf(start) === 0 && durationMinutes > 0 && durationMinutes % 1440 === 0);

/** The time chip: start day as caption, range as value. `spill` marks a range that ends on another day. */
export function timeChipOf(start: Date, end: Date): { caption: string; value: string; spill: boolean } {
	const spill = !isSameDay(start, end);
	const to = spill ? `${format(end, "HH:mm")} ${weekdayShort(end)}` : format(end, "HH:mm");
	return {
		caption: `${weekdayShort(start)}, ${format(start, "d/M")}`,
		value: t("{from} to {to}", { from: format(start, "HH:mm"), to }),
		spill,
	};
}

/** How far through its span a session is at `now`: 0 before it starts, 1 once it ends. */
export const elapsedFraction = (start: Date, end: Date, now: Date): number => {
	const span = end.getTime() - start.getTime();
	return span <= 0 ? (now >= end ? 1 : 0) : Math.min(1, Math.max(0, (now.getTime() - start.getTime()) / span));
};
