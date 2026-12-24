import { type SeriesPatch, type SeriesScope, seriesDayChanges, seriesWeekdays } from "@/shared";
import { format } from "date-fns";
import { resolveTerm } from "@/lib/dlu/season";
import { fold } from "@/lib/fold";
import { addDaysTo, numOf, repeatDaysOf, repeatEnd, repeatStart, spanEnd } from "@/zen/lib/nlu/reader/repeat";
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
	const days = sittings?.days;
	const own = days?.[(sittings?.own ?? 1) - 1] ?? today;

	const only = !!take(THIS_ONE);
	const range = take(RANGE);
	if (range) {
		scope = "range";
		start = dayOf(range[1], range[2], now);
		until = dayOf(range[3], range[4], now);
	} else if (take(TERM)) until = resolveTerm(now.getTime()).end;
	else {
		const end = repeatEnd(raw, ref, !!sittings);
		if (end) {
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
	const had = seriesWeekdays(days ?? []);
	let byday = on?.byday;
	if (on?.add && days) byday = [...new Set([...had, ...on.add])];
	if (on?.drop && days) byday = had.filter((d) => !on.drop?.includes(d));
	const skip = on?.skip;
	if (on && (byday?.length || skip)) blank(on.start, on.end);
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
	const here = !!take(HERE);
	const whole = !!take(WHOLE);
	const stop = !!take(STOP);

	let rest = cut ? raw.replace(/\s+/g, " ").replace(/\s+([,;.])/g, "$1").replace(/^[\s,;.]+|[\s,;]+$/g, "") : text;
	if (cut && FILLER.test(fold(rest).text)) rest = "";
	// "từ thứ 2" with nothing else to change moves the start; with a new time it says from when.
	const begin = first?.begin || (first && !rest && !byday && !skip && count === undefined && !until);
	const since = first && !begin ? first.day : undefined;
	if (first && begin) start = first.day;
	if (range && !rest) scope = "following";
	else if (range) start = undefined;
	if (scope === "one" && !only && (start || since || until || count !== undefined || byday || skip || here || whole)) scope = "following";
	return { scope, ...(start && { start }), until, count, ...(byday && { byday }), ...(skip && { skip }), stop, ...(here && { here }), ...(since && { since }), rest };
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
