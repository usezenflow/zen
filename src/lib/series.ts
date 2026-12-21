import { type SeriesScope, seriesNextDays } from "@/shared";
import { format } from "date-fns";
import { resolveTerm } from "@/lib/dlu/season";
import { fold } from "@/lib/fold";

/** What a line says about its series, and the line left for the reader. */
export interface SeriesWords {
	scope: SeriesScope;
	/** Last local day `YYYY-MM-DD`. */
	until?: string;
	/** Total sittings of the series. */
	count?: number;
	/** "dừng" at the end: the series stops after this sitting. */
	stop: boolean;
	/** The line without the series words, so their dates never read as a move. */
	rest: string;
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
const UNTIL = new RegExp(`\\bden ${DATE}\\b`);
const TERM = /\bhet hoc ky\b/;
/** "thêm 4 buổi" and "bớt 2 buổi" add to or drop from the total, so they need `sittings`. */
const COUNT = /\b(them |bot )?(\d{1,2}) buoi\b/;
const SCOPE = /\b(moi( tuan)?|tat ca|tu gio|tu tuan sau)\b/;
const STOP = /(^|\s)dung\s*$/;

/**
 * The series words of a line, in the folded text: a range, an until date, the term end, a count, a scope
 * word or a trailing "dừng". Each one is cut out of `rest`. Without any, the scope is `one` and `rest` is the line.
 * `sittings` is the series' total and this sitting's 1-based number: "thêm n" and "bớt n" set the count to the total
 * plus or minus n, never below this sitting.
 */
export function seriesWords(text: string, now: Date, sittings?: { total: number; own: number }): SeriesWords {
	const { text: folded0, map } = fold(text);
	let folded = folded0;
	const spans: [number, number][] = [];
	const take = (re: RegExp) => {
		const m = re.exec(folded);
		if (!m) return undefined;
		spans.push([m.index, m.index + m[0].length]);
		folded = folded.slice(0, m.index) + " ".repeat(m[0].length) + folded.slice(m.index + m[0].length);
		return m;
	};

	let scope: SeriesScope = "one";
	let until: string | undefined;
	let count: number | undefined;

	const range = take(RANGE);
	if (range) {
		scope = "range";
		until = dayOf(range[3], range[4], now);
	} else {
		const to = take(UNTIL);
		if (to) {
			scope = "following";
			until = dayOf(to[1], to[2], now);
		}
	}
	if (TERM.test(folded)) {
		take(TERM);
		if (scope === "one") scope = "following";
		if (!until) until = resolveTerm(now.getTime()).end;
	}
	const n = COUNT.exec(folded);
	if (n && (!n[1] || sittings)) {
		take(COUNT);
		count = Number(n[2]);
		if (n[1] && sittings) count = Math.max(sittings.own, sittings.total + (n[1] === "bot " ? -count : count));
		if (scope === "one") scope = "following";
	}
	if (take(SCOPE) && scope === "one") scope = "following";
	const stop = !!take(STOP);

	let rest = text;
	if (spans.length) {
		let out = "";
		let at = 0;
		for (const [s, e] of spans.sort((a, b) => a[0] - b[0])) {
			out += `${text.slice(at, map[s])} `;
			at = e < map.length ? map[e] : text.length;
		}
		rest = (out + text.slice(at)).replace(/\s+/g, " ").trim();
	}
	return { scope, until, count, stop, rest };
}

export interface SeriesEdit {
	/** Undefined for a plain change to one sitting. */
	scope?: SeriesScope;
	until?: string;
	count?: number;
	startTime?: string;
	durationMinutes?: number;
	/** A stop: the toast says so. Not sent to the API. */
	stop?: boolean;
}

/** The series patch a line makes. "dừng" keeps this sitting and ends the rest; `sittingDay` is its `YYYY-MM-DD`. */
export function seriesEdit(words: SeriesWords, change: Pick<SeriesEdit, "startTime" | "durationMinutes">, sittingDay: string): SeriesEdit {
	if (words.stop) return { scope: "following", until: sittingDay, stop: true };
	if (words.scope === "one" && !words.until && !words.count) return change;
	return { scope: words.scope, until: words.until, count: words.count, ...change };
}

/** Day of the 1-based `n`th sitting: a loaded one, else the next day in the pattern after the last, at its clock. */
export function sittingDay(starts: Date[], n: number): Date | undefined {
	if (!starts.length) return undefined;
	if (n <= starts.length) return starts[Math.max(1, n) - 1];
	const last = starts[starts.length - 1];
	const day = seriesNextDays(
		starts.map((d) => format(d, "yyyy-MM-dd")),
		n - starts.length,
	).at(-1);
	if (!day) return undefined;
	const [y, m, d] = day.split("-").map(Number);
	return new Date(y, m - 1, d, last.getHours(), last.getMinutes());
}

/** Total sittings after the line's words: a count, a stop, or every sitting up to a last day; never below this one. */
export function seriesTotal(words: SeriesWords, starts: Date[], own: number): number {
	if (words.stop) return own;
	if (words.count !== undefined) return Math.max(own, words.count);
	if (!words.until) return starts.length;
	let n = own;
	while (n < 60 && (sittingDay(starts, n + 1)?.getTime() ?? Infinity) <= new Date(`${words.until}T23:59:59`).getTime()) n++;
	return n;
}
