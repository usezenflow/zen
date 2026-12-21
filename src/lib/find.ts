import { zonedDate } from "@/core";
import { type Session, type SessionType, STUDENT_ABBREVIATIONS } from "@/shared";
import { startOfDay } from "date-fns";
import { fold, osa } from "@/lib/fold";

export type Lang = "vi" | "en";
export type Kind = "plan" | "lecture" | "exam" | "exam_prep" | "assignment" | "assignment_prep" | "busy" | "holiday";

/** A search line: type, status, due and repeat words as filters, the rest as loose words. */
export interface Query {
	words: string[]; // folded; each must hit the title, course, room or teacher
	types: { type: Kind; words: string[] }[]; // "thi": an exam (or its prep), or the cue's words in the text
	due: boolean; // "hạn": only rows with a deadline
	status?: "live" | "done" | "late";
	repeat: boolean; // "mỗi tuần": only series
}

/** A scheduled session on the wall clock of the user's timezone, in epoch ms. */
export interface Hit {
	session: Session;
	kind: Kind;
	start: number;
	end: number;
	deadline?: number;
}

// Folded cue phrases, longest first wins. A type word also counts as text, so "thi" keeps "Thi Giải tích" either way.
const TYPES: [string, Kind][] = [
	["lich thi", "exam"],
	["kiem tra", "exam"],
	["thi", "exam"],
	["exam", "exam"],
	["thoi khoa bieu", "lecture"],
	["lich hoc", "lecture"],
	["len lop", "lecture"],
	["tkb", "lecture"],
	["tiet", "lecture"],
	["class", "lecture"],
	["bai tap", "assignment"],
	["assignment", "assignment"],
	["lich ban", "busy"],
	["co dinh", "busy"],
];
const DUE = ["han nop", "han", "deadline", "nop", "due"];
const STATUS: [string, NonNullable<Query["status"]>][] = [
	["chua xong", "live"],
	["chua lam", "live"],
	["con lai", "live"],
	["not done", "live"],
	["da xong", "done"],
	["xong roi", "done"],
	["hoan thanh", "done"],
	["da lam", "done"],
	["xong", "done"],
	["done", "done"],
	["qua han", "late"],
	["bo lo", "late"],
	["tre", "late"],
	["late", "late"],
];
const REPEATS = ["moi tuan", "moi ngay", "hang tuan", "hang ngay", "every week", "every day", "weekly", "daily"];
// Words that carry no meaning in a search ("lịch môn web của mình"): dropped rather than required.
const STOP = new Set([
	"mon",
	"cua",
	"cac",
	"nhung",
	"co",
	"gi",
	"nao",
	"o",
	"luc",
	"vao",
	"ngay",
	"buoi",
	"viec",
	"tim",
	"xem",
	"lich",
	"cho",
	"voi",
	"va",
	"trong",
	"nhe",
	"la",
	"minh",
	"tui",
	"em",
	"the",
	"my",
	"for",
	"on",
	"at",
	"in",
	"a",
	"an",
	"of",
	"show",
	"find",
]);
const ABBR = new Map(Object.entries(STUDENT_ABBREVIATIONS).map(([k, v]) => [fold(k).text, words(v).map((x) => x.w)]));

const dayOf = (ms: number) => startOfDay(ms).getTime();

type W = { w: string; a: number; b: number };
/** Folded words of `s` with their [a, b) span in `s`. */
function words(s: string): W[] {
	const { text, map } = fold(s);
	return [...text.matchAll(/[\p{L}\p{N}]+(?:\.[\p{L}\p{N}]+)*/gu)].map((m) => {
		const e = m.index + m[0].length;
		return { w: m[0], a: map[m.index], b: e < map.length ? map[e] : s.length };
	});
}

/** A word as it sounds to a Vietnamese typist or recognizer: stretched letters shrunk, and the pairs often swapped (d/gi/r, ch/tr, s/x, ph/f) one. "gioi tich" and "zai tich" both read "giải tích". */
const sound = (w: string) =>
	w
		.replace(/(.)\1+/g, "$1")
		.replace(/^(?:gi|r|z)(?=[aeiouy])/, "d")
		.replace(/^tr/, "ch")
		.replace(/^x/, "s")
		.replace(/^ph/, "f");

/** Indices of `ws` that word `t` hits: a prefix (across joined words: "giaitich"), inside a word, an acronym ("csdl"),
 *  a known abbreviation ("oop"), or one typo off. */
function hit(t: string, ws: string[]): number[] {
	if (/^\d+$/.test(t)) return ws.flatMap((w, i) => (w === t ? [i] : [])); // a number names one thing: "bài 1" is never "Bài 12"
	const out = new Set<number>(),
		add = (i: number, j: number) => {
			for (let k = i; k <= j; k++) out.add(k);
		};
	const ab = ABBR.get(t),
		st = sound(t);
	for (let i = 0; i < ws.length; i++) {
		let rest = t,
			j = i;
		while (j < ws.length - 1 && rest.length > ws[j].length && rest.startsWith(ws[j])) rest = rest.slice(ws[j++].length);
		if (ws[j].startsWith(rest)) add(i, j);
		else if (t.length >= 3 && ws[i].includes(t)) add(i, i);
		if (t.length >= 2 && i + t.length <= ws.length && [...t].every((c, k) => ws[i + k][0] === c)) add(i, i + t.length - 1);
		// an acronym one typo off, from four letters: "csld" for "Cơ sở dữ liệu"
		if (
			t.length >= 4 &&
			i + t.length <= ws.length &&
			osa(
				t,
				ws
					.slice(i, i + t.length)
					.map((w) => w[0])
					.join(""),
			) === 1
		)
			add(i, i + t.length - 1);
		if (ab && ab.every((p, k) => ws[i + k] === p)) add(i, i + ab.length - 1);
		if (t.length >= 3 && sound(ws[i]).startsWith(st)) add(i, i); // a sound-alike, or its start ("xaitich")
		// One typo from four letters, two from eight; a three-letter word only forgives a swap ("coa"), or "thi" would find "tai".
		const near = (w: string) => osa(t, w) <= (t.length >= 8 ? 2 : 1) && (t.length >= 4 || [...t].sort().join() === [...w].sort().join());
		if (t.length >= 3 && (near(ws[i]) || (ws[i].length > t.length && near(ws[i].slice(0, t.length))))) add(i, i);
	}
	return [...out];
}

/** A type word ("thi") counts only as a whole word: "thi" is not the start of "thiết kế". */
const whole = (t: string, ws: string[]) => ws.flatMap((w, i) => (w === t ? [i] : []));

/** Reads the query: type, status, due and repeat words are filters, every other word must hit the title or room. */
export function parse(raw: string): Query {
	const q: Query = { words: [], types: [], due: false, repeat: false };
	const wl = words(raw),
		ws = wl.map((x) => x.w);
	const at = (i: number, p: string) => {
		const ps = p.split(" ");
		return ps.every((x, k) => ws[i + k] === x) ? ps.length : 0;
	};
	for (let i = 0; i < ws.length; ) {
		let n: number;
		const st = STATUS.find(([p]) => at(i, p)),
			ty = TYPES.find(([p]) => at(i, p)),
			due = DUE.find((p) => at(i, p)),
			rep = REPEATS.find((p) => at(i, p));
		if (st) {
			q.status = st[1];
			n = at(i, st[0]);
		} else if (rep) {
			q.repeat = true;
			n = at(i, rep);
		} else if (due) {
			q.due = true;
			n = at(i, due);
		} else if (ty) {
			q.types.push({ type: ty[1], words: ty[0].split(" ") });
			n = at(i, ty[0]);
		} else {
			if (!STOP.has(ws[i]) || raw.slice(wl[i].a, wl[i].b).toLowerCase() !== ws[i]) q.words.push(ws[i]);
			n = 1;
		} // "ôn" is a word, only bare "on" is a stopword
		i += n;
	}
	return q;
}

const KIND: Record<SessionType, Kind> = { TASK: "plan", ASSIGNMENT: "assignment", EXAM: "exam", LECTURE: "lecture", DND: "busy", HOLIDAY: "holiday" };
const fixed = (k: Kind) => k === "lecture" || k === "exam" || k === "busy" || k === "holiday";

/** Scheduled sessions as hits. A study sitting takes its exam's or assignment's kind, so "thi" finds its prep. */
export function hitsOf(sessions: Session[], tz: string): Hit[] {
	const byId = new Map(sessions.map((s) => [s.id, s.type]));
	return sessions.flatMap((s) => {
		if (!s.scheduledStartTime) return [];
		const start = zonedDate(s.scheduledStartTime, tz).getTime();
		const prep = s.prepForSessionId ? byId.get(s.prepForSessionId) : undefined;
		const kind = s.prepForSessionId ? (prep === "EXAM" ? "exam_prep" : prep === "ASSIGNMENT" ? "assignment_prep" : "plan") : KIND[s.type];
		return [{ session: s, kind, start, end: start + s.durationMinutes * 60_000, deadline: s.deadline ? zonedDate(s.deadline, tz).getTime() : undefined }];
	});
}

// A hit's folded words, once per object: a search scans every hit per query.
const hays = new WeakMap<Hit, string[]>();
const hayOf = (x: Hit) => {
	let h = hays.get(x);
	if (!h) hays.set(x, (h = [x.session.title, x.session.location].filter((s): s is string => !!s).flatMap((s) => words(s).map((w) => w.w))));
	return h;
};

/** Does `x` pass every filter and hit every word? `wordsChecked`: the server matched the words, test only the filters. */
export function matches(x: Hit, q: Query, now: number, wordsChecked = false): boolean {
	const hay = hayOf(x),
		done = x.session.completedAt != null;
	if (
		q.types.length &&
		!q.types.some(
			(c) =>
				c.type === x.kind ||
				(c.type === "exam" && x.kind === "exam_prep") ||
				(c.type === "assignment" && x.kind === "assignment_prep") ||
				c.words.every((w) => whole(w, hay).length),
		)
	)
		return false;
	if (q.status === "live" && done) return false;
	if (q.status === "done" && !done) return false;
	if (q.status === "late" && (fixed(x.kind) || done || (x.deadline ?? x.end) >= now)) return false; // lectures, exams, busy blocks are never ticked, so never late
	if (q.repeat && !x.session.seriesId && !x.session.timetableGroupId) return false;
	if (q.due && x.deadline === undefined) return false;
	return wordsChecked || q.words.every((w) => hit(w, hay).length > 0);
}

/** Title spans to tint: whole words hit by the query's words or type words, neighbours merged ("Báo cáo"). */
export function hits(title: string, q: Query): [number, number][] {
	const ws = words(title),
		fw = ws.map((x) => x.w),
		on = new Set([...q.words.flatMap((w) => hit(w, fw)), ...q.types.flatMap((c) => c.words).flatMap((w) => whole(w, fw))]);
	const out: [number, number][] = [];
	ws.forEach((x, i) => {
		if (!on.has(i)) return;
		const last = out[out.length - 1];
		if (last && on.has(i - 1) && !title.slice(last[1], x.a).trim()) last[1] = x.b;
		else out.push([x.a, x.b]);
	});
	return out;
}

/** Anything to search by? An empty or all-stopword query lists nothing. */
export const asked = (q: Query) => !!(q.words.length || q.types.length || q.due || q.status || q.repeat);

/** Matching hits by day: today and later ascending, then past days newest first. Each hit is its own row. */
export function found(hs: Hit[], q: Query, now: number, wordsChecked = false): { day: number; xs: Hit[] }[] {
	if (!asked(q)) return [];
	const today = dayOf(now),
		days = new Map<number, Hit[]>();
	for (const x of hs)
		if (matches(x, q, now, wordsChecked)) {
			const d = dayOf(x.start);
			days.set(d, [...(days.get(d) ?? []), x]);
		}
	return [...days]
		.map(([day, xs]) => ({ day, xs: xs.sort((a, b) => a.start - b.start) }))
		.sort((a, b) => (a.day >= today !== b.day >= today ? (a.day >= today ? -1 : 1) : a.day >= today ? a.day - b.day : b.day - a.day));
}

// Phrases before a course name on an exam row ("Thi Mẫu thiết kế", "Kiểm tra giữa kỳ Triết", "Kỳ thi Toán"). Whole phrases, not single words:
// "Kiểm thử phần mềm" and "Kỹ thuật lập trình" are courses ("kiem", "ky" alone are not exam words). Not "học": "Học máy" is a course.
const EXAM_LEAD: string[][] = [["kiem", "tra"], ["giua", "ky"], ["cuoi", "ky"], ["ky", "thi"], ["thi"], ["on"], ["exam"]];
/** A course's whole name, as the timetable writes it, past exam words. Never cut: Vietnamese words span syllables ("thiết kế"). */
export function courseName(title: string): string {
	const ws = words(title);
	let from = 0;
	for (let hit = true; hit && from < ws.length; ) {
		const p = EXAM_LEAD.find((ph) => ph.every((w, k) => ws[from + k]?.w === w));
		hit = !!p;
		if (p) from += p.length;
	}
	return from >= ws.length ? title.trim() : title.slice(ws[from].a, ws[ws.length - 1].b);
}

export type Suggestion = { q: string; name?: string }; // name: the course a short query stands for, for the line under it

const COPY: Record<Lang, { examList: string; due: string; unfinished: string; done: string; late: string; every: string }> = {
	vi: { examList: "lịch thi", due: "hạn", unfinished: "bài tập chưa xong", done: "đã xong", late: "trễ", every: "mỗi tuần" },
	en: { examList: "exams", due: "due", unfinished: "assignment not done", done: "done", late: "late", every: "every week" },
};

/** Five searches drawn from the user's own sessions, each gathering a handful of them.
 *  A candidate counts when it finds 2 to 12 rows; single finds only fill what is left. */
export function suggest(hs: Hit[], now: number, lang: Lang): Suggestion[] {
	const c = COPY[lang];
	const open = hs.filter((x) => x.session.completedAt == null && x.start >= dayOf(now));
	const first = (xs: Hit[], f: (x: Hit) => number) => [...xs].sort((a, b) => f(a) - f(b))[0];
	const counts = new Map<string, number>(); // each candidate is counted once: the sort below asks again and again
	const n = (q: string) => {
		let k = counts.get(q);
		if (k === undefined) counts.set(q, (k = found(hs, parse(q), now).reduce((a, g) => a + g.xs.length, 0)));
		return k;
	};
	// Courses are named from timetable rows (lectures, exams), never from LMS text, which teachers type and misspell.
	const names = new Map<string, string>();
	for (const x of open)
		if (x.kind === "lecture" || x.kind === "exam") {
			const name = courseName(x.session.title);
			names.set(fold(name).text, name);
		}
	// A long name goes by its initials, the way students write it ("ptudd"), when they find the same rows.
	const courses = [...names.values()]
		.map((name) => {
			const ws = words(name),
				full = name.toLowerCase(),
				acr = ws.map((w) => w.w[0]).join("");
			return { q: ws.length > 4 && n(acr) === n(full) ? acr : full, name };
		})
		.sort((a, b) => n(b.q) - n(a.q))
		.slice(0, 2);
	const room = first(
		open.filter((x) => (x.kind === "lecture" || x.kind === "exam") && x.session.location),
		(x) => x.start,
	)?.session.location;
	const cands: Suggestion[] = [
		...courses.map((k) => (k.q === k.name.toLowerCase() ? { q: k.q } : k)),
		...[c.examList, c.due, c.unfinished, room?.toLowerCase(), c.done, c.late, c.every].filter((q): q is string => !!q).map((q) => ({ q })),
	].filter((k, i, a) => a.findIndex((d) => d.q === k.q) === i);
	const sized = cands.map((k) => ({ k, count: n(k.q) }));
	return [...sized.filter((x) => x.count >= 2 && x.count <= 12), ...sized.filter((x) => x.count === 1 || x.count > 12)].slice(0, 5).map((x) => x.k);
}

/** Samples for an empty suggestion list. */
export const SAMPLES: Record<Lang, string[]> = {
	vi: ["lịch thi", "hạn chưa xong", "csdl", "trễ"],
	en: ["exams", "due not done", "assignment", "late"],
};
