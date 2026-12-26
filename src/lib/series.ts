import { type SeriesPatch, type SeriesScope, seriesDayChanges, seriesWeekdays } from "@/shared";
import { format } from "date-fns";
import { resolveTerm } from "@/lib/dlu/season";
import { fold } from "@/lib/fold";
import { addDaysTo, moveDayOf, numOf, repeatDaysOf, repeatEnd, repeatStart, spanEnd, weekdayOfDay } from "@/zen/lib/nlu/reader/repeat";
import { unshort } from "@/zen/lib/nlu/reader/short";

/** What a line says about its series, and the line left for the reader. */
export interface SeriesWords {
	scope: SeriesScope;
	/** First local day `YYYY-MM-DD`. */
	start?: string;
	/** Last local day `YYYY-MM-DD`. */
	until?: string;
	/** Total sittings of the series. */
	count?: number;
	/** The weekdays it is on, JavaScript numbers. */
	byday?: number[];
	/** How often: "hàng tuần" is every 1 week, "cách ngày" every 2 days. On a series that is already placed, 2 and up also come as `skip`. */
	every?: { n: number; unit: "day" | "week" };
	/** Local days with no sitting. */
	skip?: string[];
	/** "dừng" at the end: the series stops after this sitting. */
	stop: boolean;
	/** The line names this sitting as the first one to change ("từ giờ"), not the whole series. */
	here?: boolean;
	/** The first day the change holds from: "từ tuần sau 7h tối". */
	since?: string;
	/** The line without the series words, so their dates never read as a move. */
	rest: string;
}

/** The series a line is said on: its sittings, this one's 1-based number, and each one's local day in order. */
export interface Sittings {
	total: number;
	own: number;
	days?: string[];
}

/** `d/m` read in the year it falls on or after `now`. */
function dayOf(d: string, m: string, now: Date): string {
	const today = format(now, "yyyy-MM-dd");
	const year = now.getFullYear();
	const day = `${year}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
	return day < today ? `${year + 1}${day.slice(4)}` : day;
}

const WEEK_MS = 7 * 864e5;
/** The Monday-based week of a local day, counted from the epoch. */
const weekOf = (day: string) => Math.floor(Date.parse(addDaysTo(day, -((weekdayOfDay(day) + 6) % 7))) / WEEK_MS);

const DATE = "(\\d{1,2})\\/(\\d{1,2})";
const RANGE = new RegExp(`\\btu ${DATE} den ${DATE}\\b`);
const TERM = /\b(?:(?:den |toi |until )?(?:het|cuoi) (?:hoc )?ky|(?:until )?(?:the )?end of (?:the )?(?:term|semester))\b/;
const N = "\\d{1,3}|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi|one|two|three|four|five|six|seven|eight|nine|ten";
/** "thêm 4 buổi" and "bớt 2 buổi" add to or drop from the total and "còn 3 buổi" counts from this one, so they need `sittings`. */
const COUNT = new RegExp(
	`\\b(?:(?:lap(?: lai)?|repeat) )?(?:(them|add|plus)|(bot|giam|cat|cut|drop|remove)|(con(?: lai)?)|chi|only|just)? ?\\b(${N}) (?:buoi|lan|sessions?|times)(?: (nua|more|left))?\\b(?: thoi\\b)?(?! ?(?:/|mot |moi |a |per )?(?:tuan|week|hoc)\\b)`,
);
const THIS_ONE = /\b(?:chi (?:moi )?(?:buoi|lan|hom) nay|only this(?: one| session)?|just this(?: one| session)?)\b/;
const HERE = /\b(?:(?:ke )?tu (?:gio|nay|day|buoi nay|hom nay|now)(?: (?:tro di|ve sau))?|buoi nay va (?:cac buoi )?sau|(?:cac |nhung )buoi (?:sau|con lai)|ve sau|from now(?: on)?|this and (?:later|following)|the rest)\b/;
const WHOLE = /\b(?:moi (?:tuan|buoi)|hang tuan|tat ca(?: cac)?(?: buoi)?|ca (?:chuoi|lich|loat)|toan bo|every(?: week| session)?|all(?: sessions| of them)?|the whole series|moi)\b/;
/** "xóa các buổi sau": the rest of the series goes, a stop rather than a change of its days. */
const DROP_REST = /\b(?:(?:xoa|huy|bo) (?:cac )?buoi (?:sau|con lai)|(?:delete|cancel|remove) (?:the )?rest)\b/;
/** "xóa tất cả": it deletes sittings, which this line does not do, so the line stays whole. */
const WIPE = /\b(?:xoa|huy|delete|remove|cancel) (?:tat ca|all)\b/;
/** "bỏ buổi đầu", "skip the last one": the first or the last sitting. */
const EDGE = /\b(?:bo|nghi|skip|huy|cancel) (?:(?:buoi|session|the) )*(dau tien|dau|first|cuoi|last)(?: (?:buoi|session|one))?\b/;
const STOP =
	/(?:^|\s)(?:(?:dung|ngung|ket thuc)(?: lai| lap(?: lai)?)?(?: tu day| tai day| o day| sau buoi nay| luon)?|(?:khong|ko|k|thoi|bo|huy|tat) lap(?: lai)?(?: nua)?|(?:stop|end|don.?t)(?: repeating| repeat| the series| here| after this(?: one)?)?)\s*$/;
/** What a line is left with once its series words are read. */
const FILLER = /^(?:[\s,.;]|\b(?:chi|thoi|lap|lai|nua|di|nhe|nha|con|va|cho|den|vao|only|repeat|just|please|and|on|the)\b)*$/;

/**
 * The series words of a line: the days it is on or skips, where it ends (a day, a length, the term, a count), a scope
 * word or a trailing "dừng". Each one is cut out of `rest`. Without any, the scope is `one` and `rest` is the line.
 * `sittings` is the series itself: "thêm n" and "bớt n" set the count to the total plus or minus n, never below this
 * sitting; "2 tuần" runs from its first sitting, or from this one when that is over.
 */
export function seriesWords(text: string, now: Date, sittings?: Sittings): SeriesWords {
	let raw = unshort(text);
	const ref = { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
	const today = format(now, "yyyy-MM-dd");
	let cut = false;
	// Blanked, so a later match never spans two phrases.
	const blank = (start: number, end: number) => {
		cut = true;
		raw = raw.slice(0, start) + " ".repeat(end - start) + raw.slice(end);
	};
	const take = (re: RegExp) => {
		const f = fold(raw);
		const m = re.exec(f.text);
		if (m) blank(f.map[m.index], f.map[m.index + m[0].length] ?? raw.length);
		return m;
	};

	let scope: SeriesScope = "one";
	let until: string | undefined;
	let count: number | undefined;
	let start: string | undefined;
	let since: string | undefined;
	const days = sittings?.days;
	const own = days?.[(sittings?.own ?? 1) - 1] ?? today;
	const had = seriesWeekdays(days ?? []);

	const only = !!take(THIS_ONE);
	const range = take(RANGE);
	// "đổi t4 sang t5" moves one weekday of the series; a line on a weekday the series is not on stays in rest.
	const mv = days ? moveDayOf(raw) : undefined;
	const moved = mv && had.includes(mv.from) ? mv : undefined;
	if (moved) blank(moved.start, moved.end);
	if (range) {
		scope = "range";
		start = dayOf(range[1], range[2], now);
		until = dayOf(range[3], range[4], now);
	} else if (take(TERM)) until = resolveTerm(now.getTime()).end;
	else {
		const end = repeatEnd(raw, ref, !!sittings, !!days?.length);
		// "gia hạn 2 ngày" extends a series; with no sittings there is nothing to extend, so the words stay in the line.
		if (end && (end.span?.from !== "last" || days?.length)) {
			blank(end.start, end.end);
			const { span } = end;
			if (!span) until = end.until;
			else if (span.from === "last" && days?.length) until = spanEnd(addDaysTo(days[days.length - 1], 1), span);
			else {
				until = spanEnd(span.from === "start" ? (days?.[0] ?? today) : today, span);
				if (until < own) until = spanEnd(own, span);
			}
		}
	}

	const on = repeatDaysOf(raw, ref);
	let byday = on?.byday;
	if (on?.add && days) byday = [...new Set([...had, ...on.add])];
	if (on?.drop && days) byday = had.filter((d) => !on.drop?.includes(d));
	// Moving a weekday keeps the others; a weekday already on the series merges with the moved one.
	if (moved) byday = [...new Set(had.map((d) => (d === moved.from ? moved.to : d)))].sort();
	let skip = on?.skip;
	const every = on?.every;
	if (on && (byday?.length || skip || every)) blank(on.start, on.end);

	// A rate on a placed series: "cách tuần" keeps its weekdays and skips the odd weeks from the own sitting's;
	// "2 tuần 1 lần" keeps only the own sitting's weekday; "cách ngày" skips every second sitting from its own on.
	if (every && days?.length && every.n > 1) {
		const { n, unit } = every;
		const later = days.slice((sittings?.own ?? 1) - 1);
		if (unit === "week") {
			byday = on?.own || !had.length ? [weekdayOfDay(own)] : had;
			skip = [...(skip ?? []), ...later.filter((d) => (weekOf(d) - weekOf(own)) % n !== 0)];
		} else skip = [...(skip ?? []), ...later.filter((_, i) => i % n !== 0)];
	}
	// "bỏ buổi đầu" skips the first sitting from its own on, "bỏ buổi cuối" the last one.
	const edge = days ? take(EDGE) : undefined;
	if (edge && days?.length) {
		const day = /cuoi|last/.test(edge[1]) ? days[days.length - 1] : days.find((d) => d >= own);
		if (day) skip = [...(skip ?? []), day];
	}
	// Every day dropped is no series: the words stay, so the sheet says it did not get them.
	if (!byday?.length) byday = undefined;

	const first = range ? undefined : repeatStart(raw, ref);
	if (first) blank(first.start, first.end);

	const n = COUNT.exec(fold(raw).text);
	// "sau buổi học" is after class, not six sessions
	if (n && !(n[4] === "sau" && !/sáu/i.test(raw)) && (!(n[1] || n[2] || n[3] || n[5]) || sittings)) {
		take(COUNT);
		count = numOf(n[4]);
		if (sittings) {
			if (n[1]) count = sittings.total + count;
			else if (n[2]) count = sittings.total - count;
			else if (n[3] || n[5]) count = sittings.own - 1 + count;
			count = Math.max(n[2] ? sittings.own : 1, count);
		}
	}
	const dropRest = !!take(DROP_REST);
	const here = !!take(HERE);
	const whole = !WIPE.test(fold(raw).text) && !!take(WHOLE);
	const stop = dropRest || !!take(STOP);

	let rest = cut ? raw.replace(/\s+/g, " ").replace(/\s+([,;.])/g, "$1").replace(/^[\s,;.]+|[\s,;]+$/g, "") : text;
	if (cut && FILLER.test(fold(rest).text)) rest = "";
	// "từ thứ 2" with nothing else to change moves the start; with a new time it says from when.
	const begin = first?.begin || (first && !rest && !byday && !skip && count === undefined && !until);
	since = first && !begin ? first.day : undefined;
	if (first && begin) start = first.day;
	if (range && !rest) scope = "following";
	else if (range) {
		since = start;
		start = undefined;
	}
	if (scope === "one" && !only && (start || since || until || count !== undefined || byday || skip || every || here || whole)) scope = "following";
	return { scope, ...(start && { start }), until, count, ...(byday && { byday }), ...(skip && { skip }), ...(every && { every }), stop, ...(here && { here }), ...(since && { since }), rest };
}

export type SeriesEdit = Partial<Omit<SeriesPatch, "fromSessionId">> & {
	/** A stop: the toast says so. Not sent to the API. */
	stop?: boolean;
};

/** The series patch a line makes. "dừng" keeps this sitting and ends the rest; `sittingDay` is its `YYYY-MM-DD`. */
export function seriesEdit(words: SeriesWords, change: Pick<SeriesEdit, "startTime" | "durationMinutes" | "text">, sittingDay: string): SeriesEdit {
	if (words.stop) return { ...change, scope: "following", until: sittingDay, stop: true };
	if (words.scope === "one") return change;
	return {
		scope: words.scope,
		...(words.start && { start: words.start }),
		until: words.until,
		count: words.count,
		...(words.byday && { byday: words.byday }),
		...(words.skip && { skip: words.skip }),
		...change,
	};
}

/** The local days of the series after the words, in order; `from` is the first day they reach. */
export function seriesDays(words: SeriesWords, days: string[], from: string): string[] {
	if (words.stop) return days.filter((d) => d <= from);
	if (words.scope !== "following") return days;
	const { drop, add } = seriesDayChanges(days, from, words);
	return [...days.filter((d) => !drop.has(d)), ...add].sort();
}
