import { describe, expect, it } from "vitest";
import { resolveTerm } from "./dlu/season";
import { seriesEdit, seriesTotal, seriesWords, sittingDay } from "./series";

const now = new Date(2026, 11, 14, 9, 0);

describe("seriesWords", () => {
	it("leaves a plain line alone", () => {
		expect(seriesWords("Ôn CSDL 17h", now)).toEqual({ scope: "one", until: undefined, count: undefined, stop: false, rest: "Ôn CSDL 17h" });
	});
	it("reads a repeat cue as this and later and keeps the title's diacritics", () => {
		const w = seriesWords("Tiếng Anh mỗi tuần 19h", now);
		expect(w).toMatchObject({ scope: "following", rest: "Tiếng Anh 19h" });
	});
	it("reads a series length in sittings", () => {
		expect(seriesWords("Tiếng Anh 8 buổi", now)).toMatchObject({ scope: "following", count: 8, rest: "Tiếng Anh" });
	});
	it("adds and drops sittings from the total, never below this one", () => {
		const at = (text: string, own = 3) => seriesWords(text, now, { total: 8, own });
		expect(at("Tiếng Anh thêm 4 buổi")).toMatchObject({ scope: "following", count: 12, rest: "Tiếng Anh" });
		expect(at("Tiếng Anh bớt 2 buổi")).toMatchObject({ count: 6, rest: "Tiếng Anh" });
		expect(at("Tiếng Anh bớt 9 buổi").count).toBe(3);
	});
	it("leaves add and drop counts in the line without the total", () => {
		expect(seriesWords("Tiếng Anh thêm 4 buổi", now)).toMatchObject({ scope: "one", count: undefined, rest: "Tiếng Anh thêm 4 buổi" });
	});
	it("reads until a day, rolling into next year when the day has passed", () => {
		expect(seriesWords("Tiếng Anh đến 20/1", now)).toMatchObject({ scope: "following", until: "2027-01-20", rest: "Tiếng Anh" });
		expect(seriesWords("Tiếng Anh đến 20/12", now)).toMatchObject({ until: "2026-12-20" });
	});
	it("reads a range and keeps the date out of the line", () => {
		const w = seriesWords("Tiếng Anh từ 3/1 đến 20/1 19h", now);
		expect(w).toMatchObject({ scope: "range", until: "2027-01-20", rest: "Tiếng Anh 19h" });
	});
	it("reads hết học kỳ as the term end", () => {
		const w = seriesWords("Tiếng Anh hết học kỳ", now);
		expect(w).toMatchObject({ scope: "following", until: resolveTerm(now.getTime()).end, rest: "Tiếng Anh" });
		expect(w.until).toMatch(/^\d{4}-\d{2}-\d{2}$/);
	});
	it("reads a trailing dừng as a stop", () => {
		expect(seriesWords("Tiếng Anh dừng", now)).toMatchObject({ stop: true, rest: "Tiếng Anh" });
	});
});

describe("seriesEdit", () => {
	it("keeps a plain change without a scope", () => {
		const words = seriesWords("Tiếng Anh 19h", now);
		expect(seriesEdit(words, { startTime: "19:00" }, "2026-12-14")).toEqual({ startTime: "19:00" });
	});
	it("ends the series after this sitting on dừng", () => {
		const words = seriesWords("Tiếng Anh dừng", now);
		expect(seriesEdit(words, {}, "2026-12-14")).toEqual({ scope: "following", until: "2026-12-14", stop: true });
	});
	it("sends the scope and length with the change", () => {
		const words = seriesWords("Tiếng Anh từ 3/1 đến 20/1 19h", now);
		expect(seriesEdit(words, { startTime: "19:00" }, "2026-12-14")).toEqual({ scope: "range", until: "2027-01-20", count: undefined, startTime: "19:00" });
	});
});

describe("sittingDay", () => {
	const week = [new Date(2026, 11, 7), new Date(2026, 11, 10), new Date(2026, 11, 14), new Date(2026, 11, 17)];
	it("reads a loaded sitting and carries the weekly pattern on", () => {
		expect(sittingDay(week, 3)).toEqual(new Date(2026, 11, 14));
		expect(sittingDay(week, 5)).toEqual(new Date(2026, 11, 21));
		expect(sittingDay(week, 6)).toEqual(new Date(2026, 11, 24));
	});
	it("keeps the clock and leaves a moved sitting out of the pattern", () => {
		const moved = [new Date(2026, 11, 1, 18), new Date(2026, 11, 3, 18), new Date(2026, 11, 8, 18), new Date(2026, 11, 10, 18), new Date(2026, 11, 12, 18)];
		expect(sittingDay(moved, 6)).toEqual(new Date(2026, 11, 15, 18));
	});
});

describe("seriesTotal", () => {
	const starts = Array.from({ length: 8 }, (_, i) => new Date(2026, 11, 7 + 7 * Math.floor(i / 2) + (i % 2) * 3));
	const words = (over: object) => ({ scope: "following" as const, stop: false, rest: "", ...over });
	it("follows a count, a stop and a last day", () => {
		expect(seriesTotal(words({ count: 12 }), starts, 3)).toBe(12);
		expect(seriesTotal(words({ stop: true }), starts, 3)).toBe(3);
		expect(seriesTotal(words({ until: "2026-12-24" }), starts, 3)).toBe(6);
		expect(seriesTotal(words({}), starts, 3)).toBe(8);
	});
});
