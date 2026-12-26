// "thêm 1 buổi tối nay", "bớt 1 buổi t6" on an item: which sessions to ask the server for, and which rows leave.
import { zonedDate, zonedWallClockToUtc } from "@/core";
import { type BatchPreviewItem, type CreateSessionInput, type EditFields, isFlexible, MAX_SITTINGS, roundDuration, SESSION_WINDOW_HOURS, type Session, seriesWeekdays, type SittingsEdit } from "@/shared";
import { format } from "date-fns";
import { fold } from "@/lib/fold";
import { clock, DAY1, endAt, plusDays, wdmOf } from "@/lib/home/edit";
import { t } from "@/lib/i18n";
import { weekdayOfDay } from "@/zen/lib/nlu/reader/repeat";
import { type SeriesWords, seriesDays } from "@/lib/series";

/** A session on the wall clock. */
export interface Sitting {
	id: string;
	start: Date;
	end: Date;
}
/** What a new session copies. */
export type Like = Pick<Session, "type" | "title" | "note" | "location" | "reminderMinutes" | "durationMinutes" | "deadline">;

// shortcut: a line places sessions at most 60 days out, the deadline cap; raise with it.
const MAX_SPAN = 60;
/** Days an undated item's new sessions may go on: the placer's own default. */
const UNDATED_DAYS = 7;
const MAX_NAMED = 3;
const dayOf = (d: Date) => format(d, "yyyy-MM-dd");
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const spanOf = (from: string, to: string, max = MAX_SPAN) => Array.from({ length: Math.min(max, Math.max(1, (Date.parse(to) - Date.parse(from)) / 864e5 + 1)) }, (_, i) => plusDays(from, i));
/** The days an edit names, in order. */
const daysOf = (e: SittingsEdit) => (e.days ? [...e.days].sort() : e.range ? spanOf(e.range.from, e.range.to ?? e.range.from) : undefined);

/** The minutes of a day the edit's words allow. */
function hoursOf(e: SittingsEdit): [number, number][] {
	if (e.after !== undefined || e.before !== undefined) return [[e.after ?? 0, e.before || DAY1]];
	return (e.windows ?? []).map((w) => [SESSION_WINDOW_HOURS[w][0] * 60, SESSION_WINDOW_HOURS[w][1] * 60]);
}

/**
 * One create per new session, each with the days it may go on, or null when the days said hold fewer than asked. The
 * sessions spread over the days: each takes its own stretch of them. `group` are the item's sessions; `growth(n)` the next `n`
 * days of its repeat, for a line that names no day.
 */
export function newSittings(e: SittingsEdit, like: Like, group: Sitting[], now: Date, tz: string, growth?: (n: number) => string[]): CreateSessionInput[] | null {
	const iso = (day: string, m: number) => {
		const [y, mo, d] = day.split("-").map(Number);
		return zonedWallClockToUtc(new Date(y, mo - 1, d, 0, m), tz).toISOString();
	};
	const today = dayOf(now), nowMin = minutesOf(now), hours = hoursOf(e);
	const said = daysOf(e);
	const count = e.n ?? (e.days && e.days.length > 1 ? e.days.length : 1);
	const grown = !said && !e.daily ? growth?.(count) : undefined;
	const due = like.deadline && Date.parse(like.deadline) > zonedWallClockToUtc(now, tz).getTime() ? like.deadline : null;
	const last = due ? dayOf(zonedDate(new Date(Date.parse(due) - 1).toISOString(), tz)) : plusDays(today, UNDATED_DAYS - 1);
	const all = said ?? grown ?? spanOf(today, e.daily || last < today ? plusDays(today, UNDATED_DAYS - 1) : last);

	const own = group.length && !isFlexible(like) ? minutesOf(group[0].start) : undefined;
	const ends = e.end === undefined ? undefined : endAt({ ...e, end: e.end }, own, e.len ?? like.durationMinutes);
	const len = roundDuration(ends?.len ?? e.len ?? like.durationMinutes + (e.by ?? 0));
	const open = all.filter((d) => d > today || (d === today && (hours.length ? hours.some(([, to]) => to - len >= nowMin) : nowMin + len <= DAY1)));
	const total = e.daily ? count * open.length : count;
	if (!open.length || total > MAX_SITTINGS || (e.n === undefined && open.length < count)) return null;

	const base = {
		type: "TASK" as const,
		title: like.title,
		note: e.note ?? like.note,
		location: e.location ?? like.location,
		reminderMinutes: e.reminders ?? like.reminderMinutes,
		durationMinutes: len,
	};
	const dueOf = (day: string) => {
		if (e.deadline) return zonedWallClockToUtc(new Date(e.deadline.replace(" ", "T")), tz).toISOString();
		return due && last >= day ? due : iso(day, DAY1 - 1);
	};
	const at = (day: string, m: number): CreateSessionInput => ({ ...base, deadline: dueOf(day), sittings: [{ start: iso(day, m), durationMinutes: len }] });
	const free = (m: number) =>
		(grown ?? open).filter((d) => {
			const from = iso(d, m), to = iso(d, m + len);
			return (d > today || (d === today && m > nowMin)) && !group.some((g) => zonedWallClockToUtc(g.start, tz).toISOString() < to && from < zonedWallClockToUtc(g.end, tz).toISOString());
		});
	const time = ends?.time ?? e.time;
	if (time !== undefined) {
		const days = e.daily ? free(time) : free(time).slice(0, total);
		return days.length && (e.daily || days.length === total) ? days.map((d) => at(d, time)) : null;
	}
	// A run at 6:00 gets another run at 6:00, where the day has none yet.
	if (own !== undefined && !hours.length) {
		const days = free(own).slice(0, total);
		if (days.length === total) return days.map((d) => at(d, own));
	}
	return Array.from({ length: total }, (_, i) => {
		const days = open.length >= total ? open.slice(Math.floor((i * open.length) / total), Math.floor(((i + 1) * open.length) / total)) : [open[i % open.length]];
		return {
			...base,
			deadline: dueOf(days[days.length - 1]),
			days,
			...(e.windows && { windows: e.windows }),
			...((e.after !== undefined || e.before !== undefined) && { clocks: hours.map(([from, to]) => ({ from: clock(from), to: clock(Math.min(to, DAY1 - 1)) })) }),
		};
	});
}

/** The next `n` days of a repeat on `days`, by its own weekdays. */
export const nextDays = (days: string[], from: string) => (n: number) =>
	seriesDays({ scope: "following", stop: false, rest: "", count: days.length + n }, days, from).filter((d) => !days.includes(d));

/** The series words that move every sitting from `from` on by `n` days, holes included, or null when a rule cannot say it. */
export function movedDays(days: string[], from: string, n: number): SeriesWords | null {
	const want = days.filter((d) => d >= from).map((d) => plusDays(d, n));
	if (!want.length) return null;
	const byday = seriesWeekdays(want), start = want[0], until = want[want.length - 1];
	const skip = spanOf(start, until, Infinity).filter((d) => byday.includes(weekdayOfDay(d)) && !want.includes(d));
	const words: SeriesWords = { scope: "following", start, until, byday, ...(skip.length && { skip }), stop: false, rest: "" };
	return seriesDays(words, days, from).join() === [...days.filter((d) => d < from), ...want].join() ? words : null;
}

/** Whether every new session got one time inside what the line asked. */
export const allPlaced = (items: BatchPreviewItem[]) => items.every((x) => !x.error && !x.outside && !x.early && x.slots.length === 1);

/** The sessions of `open`, earliest first, that a drop takes: the ones its words name, or with none the last ones. */
export function dropped(e: SittingsEdit, open: Sitting[], own: string): string[] {
	if (e.here) return [own];
	const days = daysOf(e), hours = hoursOf(e);
	const named = days || hours.length || e.time !== undefined;
	const hit = open.filter((s) => {
		const from = minutesOf(s.start);
		return (!days || days.includes(dayOf(s.start))) && (!hours.length || hours.some(([a, b]) => from >= a && from < b)) && (e.time === undefined || (e.time >= from && e.time < from + (+s.end - +s.start) / 60_000));
	});
	return (named ? hit.slice(0, e.n ?? hit.length) : hit.slice(-(e.n ?? 1))).map((s) => s.id);
}

/** "Thêm 2 buổi: T4 23/12 19:00, T5 24/12 19:00", or the first and last day of many. */
export function sittingsText(key: "Add {count} sessions" | "Drop {count} sessions", starts: Date[]): string {
	const list = [...starts].sort((a, b) => +a - +b), name = (d: Date) => wdmOf(dayOf(d));
	const when = list.length > MAX_NAMED ? t("{from} to {to}", { from: name(list[0]), to: name(list[list.length - 1]) }) : list.map((d) => `${name(d)} ${clock(minutesOf(d))}`).join(", ");
	return `${t(key, { count: list.length })}: ${when}`;
}

const MOVE = /^(?:doi|chuyen|hoan|lui|day|move|push|postpone|sang|qua|to)(?![a-z])/;
const WEEKDAY = /(?<![a-z])(?:thu ?[2-7]|t[2-7]|cn|chu nhat|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*)(?![a-z])/;
/** How many days a line about the whole series moves it: "lùi 1 ngày", "sang tuần sau", "dời sang mai". "Sang thứ 5" is a weekday, not a move: undefined. */
export function movesBy(words: SeriesWords, f: EditFields, first: string): number | undefined {
	if (f.shift?.days) return f.shift.days;
	const said = fold(words.rest).text.trim();
	if (!f.range || f.latest || words.byday || !MOVE.test(said) || WEEKDAY.test(said)) return undefined;
	const apart = (Date.parse(f.range.from) - Date.parse(first)) / 864e5;
	return f.range.to ? 7 * Math.ceil(apart / 7) : apart;
}
