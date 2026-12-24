// An edit of what the add screen is about to save: the same words and fields the saved sheet takes, set on the read item.
import { format } from "date-fns";
import { type EditFields, type ReaderItem, roundDuration, SESSION_WINDOW_HOURS, seriesWeekdays } from "@/shared";
import { fold } from "@/lib/fold";
import { clock, DAY1, endAt } from "@/lib/home/edit";
import { type SeriesWords, seriesWords } from "@/lib/series";
import { addDaysTo, boundRule, codesOf, weekdayOfDay } from "@/zen/lib/nlu/reader/repeat";

const stamp = (day: string, m: number) => (m >= DAY1 ? `${addDaysTo(day, 1)} ${clock(m - DAY1)}` : `${day} ${clock(m)}`);
const minutesOf = (s: string) => Number(s.slice(11, 13)) * 60 + Number(s.slice(14, 16));
const part = (rule: string, key: string) => new RegExp(`(?:^|;)${key}=([^;]+)`).exec(rule)?.[1];

/** The rule that is on `byday`, keeping its end and its skipped days. */
function onDays(rule: string, byday: number[]): string {
	const base = byday.length === 7 ? "FREQ=DAILY" : `FREQ=WEEKLY;BYDAY=${codesOf(byday).join(",")}`;
	return [base, ...rule.split(";").filter((p) => /^(?:UNTIL|COUNT|EXDATE)=/.test(p))].join(";");
}

/** `item` with the repeat the words ask for. `days` are the local days its sittings are on now. */
function repeated(item: ReaderItem, w: SeriesWords, days: string[], today: string): ReaderItem {
	let rule = item.rrule ?? "FREQ=DAILY";
	const next = { ...item };
	if (w.byday) rule = onDays(rule, w.byday);
	if (w.skip) rule = `${rule.replace(/;EXDATE=[\d,]+/, "")};EXDATE=${[...new Set([...(part(rule, "EXDATE")?.split(",") ?? []), ...w.skip.map((d) => d.replace(/-/g, ""))])].join(",")}`;
	const first = w.start ?? days[0] ?? today;
	if (w.start || (w.byday && item.startsAt)) {
		// A fixed repeat starts on a day it is on, or its first day is lost.
		let day = first;
		const on = w.byday ?? seriesWeekdays(days);
		while (on.length && !on.includes(weekdayOfDay(day))) day = addDaysTo(day, 1);
		if (item.startsAt) next.startsAt = `${day} ${item.startsAt.slice(11)}`;
		else next.notBefore = `${day} 00:00`;
	}
	if (w.stop) rule = boundRule(rule, { count: 1 });
	else if (w.until) rule = boundRule(rule, { until: w.until });
	else if (w.count !== undefined) rule = boundRule(rule, { count: w.count });
	next.rrule = rule;
	if (!item.rrule) {
		// Each day is its own deadline now.
		next.deadline = undefined;
		next.days = undefined;
	}
	next.inferred = next.inferred.filter((k) => k !== "rrule");
	return next;
}

/** `item` with the fields of an edit line. */
function changed(item: ReaderItem, f: EditFields, today: string, nowMin: number): ReaderItem {
	const next: ReaderItem = { ...item, inferred: [...item.inferred] };
	const said = (k: string) => (next.inferred = next.inferred.filter((x) => x !== k));
	const len = f.len ?? (f.by !== undefined && item.durationMinutes ? item.durationMinutes + f.by : undefined);
	if (len !== undefined) {
		next.durationMinutes = roundDuration(len);
		if (next.sittingMinutes && next.sittingMinutes > next.durationMinutes) next.sittingMinutes = undefined;
		said("durationMinutes");
	}
	if (f.title) next.title = f.title.charAt(0).toLocaleUpperCase("vi") + f.title.slice(1);
	if (f.note !== undefined) next.note = f.note || null;
	if (f.location !== undefined) next.location = f.location || undefined;
	if (f.reminders) next.reminderMinutes = f.reminders;
	if (f.deadline) (next.deadline = f.deadline), said("deadline");
	else if (f.deadlineDays !== undefined && item.deadline) (next.deadline = `${addDaysTo(item.deadline.slice(0, 10), f.deadlineDays)} ${item.deadline.slice(11)}`), said("deadline");

	const dayFrom = f.range?.from ?? f.days?.[0];
	const ends = f.end === undefined ? undefined : endAt({ ...f, end: f.end }, item.startsAt ? minutesOf(item.startsAt) : undefined, next.durationMinutes ?? 60);
	if (ends && ends.len !== next.durationMinutes) (next.durationMinutes = roundDuration(ends.len)), said("durationMinutes");
	const minutes = next.durationMinutes ?? 60;
	const time = ends?.time ?? f.time;
	if (item.startsAt) {
		let day = item.startsAt.slice(0, 10), at = minutesOf(item.startsAt);
		if (f.shift) {
			const moved = at + (f.shift.minutes ?? 0);
			day = addDaysTo(day, (f.shift.days ?? 0) + Math.floor(moved / DAY1));
			at = ((moved % DAY1) + DAY1) % DAY1;
		}
		if (dayFrom) day = dayFrom;
		if (time !== undefined) at = time;
		else if (f.after !== undefined) at = f.after;
		else if (f.windows?.length) {
			// "6h", then "tối": 18:00, the same clock in the part of the day said.
			const [lo, hi] = SESSION_WINDOW_HOURS[f.windows[0]].map((h) => h * 60);
			const twin = (at + 720) % DAY1;
			if (at < lo || at >= hi) at = twin >= lo && twin < hi ? twin : lo;
		}
		next.startsAt = stamp(day, at);
		return next;
	}
	if (time !== undefined) {
		// A clock pins it, as a line typed with one does.
		const day = dayFrom ?? (item.notBefore && item.notBefore.slice(0, 10) > today ? item.notBefore.slice(0, 10) : time > nowMin ? today : addDaysTo(today, 1));
		return { ...next, type: item.type === "TASK" || item.type === "ASSIGNMENT" ? "DND" : item.type, startsAt: stamp(day, time), durationMinutes: minutes, deadline: undefined, notBefore: undefined, days: undefined, windows: undefined, clocks: undefined, sittingMinutes: undefined };
	}
	if (f.shift?.days && item.deadline) next.deadline = `${addDaysTo(item.deadline.slice(0, 10), f.shift.days)} ${item.deadline.slice(11)}`;
	if (f.range) {
		next.days = undefined;
		if (f.latest) next.deadline = `${f.range.to ?? f.range.from} 23:59`;
		else {
			next.notBefore = f.range.from > today ? `${f.range.from} 00:00` : undefined;
			next.deadline = f.deadline ?? `${f.range.to ?? f.range.from} 23:59`;
			// "chiều mai, hạn 26": done on the day said, due on the other.
			if (f.deadline) next.days = Array.from({ length: (Date.parse(f.range.to ?? f.range.from) - Date.parse(f.range.from)) / 864e5 + 1 }, (_, i) => addDaysTo(f.range!.from, i));
		}
		said("deadline");
	} else if (f.days?.length) {
		next.days = f.days;
		next.notBefore = undefined;
		next.deadline = f.deadline ?? `${[...f.days].sort().at(-1)} 23:59`;
		said("deadline");
	}
	if (f.windows) (next.windows = f.windows), (next.clocks = undefined);
	if (f.after !== undefined || f.before !== undefined) {
		next.clocks = [{ from: clock(f.after ?? 0), to: clock(Math.min(f.before ?? 1439, 1439)) }];
		next.windows = undefined;
	}
	// A deadline the old part of the day set ("tối" ends at 22:00) opens up to the day's end.
	if ((f.windows || next.clocks !== item.clocks) && item.inferred.includes("deadline") && next.deadline === item.deadline && item.deadline)
		next.deadline = `${item.deadline.slice(0, 10)} 23:59`;
	return next;
}

/**
 * The read item after an edit, or null when the edit says nothing for it. `sittings` are the local days it is placed on.
 * On a repeat, days and an end change its rule; "T7" alone puts it on Saturdays. On a one-off, "mỗi ngày" makes a
 * repeat and "3 buổi" splits the work in three.
 */
export function editItem(item: ReaderItem, words: SeriesWords, fields: EditFields, sittings: string[], now: Date): ReaderItem | null {
	const today = format(now, "yyyy-MM-dd");
	let next = item;
	let f = fields;
	const ruled = !!(words.start || words.until || words.byday || words.skip || words.count !== undefined || words.stop);
	if (item.rrule || words.byday) {
		let w = words;
		if (item.rrule && (f.range || f.days)) {
			// A day said on a repeat is about the repeat: the days it is on, or its end.
			const { range, days, latest, ...rest } = f;
			f = rest;
			if (latest) w = { ...w, until: w.until ?? range?.to };
			else {
				const span = days ?? Array.from({ length: Math.min(7, range?.to ? (Date.parse(range.to) - Date.parse(range.from)) / 864e5 + 1 : 1) }, (_, i) => addDaysTo(range!.from, i));
				w = span.length === 7 ? { ...w, start: w.start ?? span[0], until: w.until ?? range?.to } : { ...w, byday: w.byday ?? [...new Set(span.map(weekdayOfDay))] };
			}
		}
		if (w !== words || ruled) next = repeated(item, w, sittings, today);
	} else if (words.count !== undefined && item.durationMinutes && !item.startsAt) {
		// "3 buổi": the same work in three sittings, each 30 minutes to 4 hours.
		const sitting = Math.min(240, Math.max(30, Math.ceil(item.durationMinutes / words.count / 5) * 5));
		next = { ...item, sittingMinutes: sitting, durationMinutes: sitting * words.count, inferred: item.inferred.filter((k) => k !== "durationMinutes") };
	} else if (words.until) f = { ...f, range: { from: today, to: words.until } };
	next = changed(next, f, today, now.getHours() * 60 + now.getMinutes());
	return JSON.stringify(next) === JSON.stringify(item) ? null : next;
}

const REPEATS = /\b(?:moi|hang|every|each|daily|weekly|lap|repeat|tuan)\b/;

/** The series words of a line said on the read item; "t2 t4 t6" on a one-off is three days to pick from, "mỗi t2 t4 t6" a repeat. */
export function wordsOf(line: string, item: ReaderItem, sittings: string[], now: Date): { words: SeriesWords; days?: string[] } {
	const words = seriesWords(line, now, { total: sittings.length, own: 1, ...(item.rrule && { days: sittings }) });
	if (item.rrule || !words.byday || REPEATS.test(fold(line).text)) return { words };
	const today = format(now, "yyyy-MM-dd");
	const { byday, ...rest } = words;
	return { words: rest, days: byday.map((d) => addDaysTo(today, (d - weekdayOfDay(today) + 7) % 7)).sort() };
}
