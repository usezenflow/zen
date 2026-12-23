import { describe, expect, it } from "vitest";
import { resolveTerm } from "./dlu/season";
import { seriesDays, seriesEdit, seriesWords } from "./series";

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

describe("seriesWords on a saved series", () => {
	// Daily from Thursday 24/12, said on its first sitting on Wednesday 23/12.
	const wed = new Date(2026, 11, 23, 19, 4);
	const days = Array.from({ length: 120 }, (_, i) => new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10));
	const say = (text: string, own = 1, list = days) => seriesWords(text, wed, { total: list.length, own, days: list });
	const left = (text: string, own = 1, list = days) => seriesDays(say(text, own, list), list, list[own - 1]);
	it.each<[string, string, number]>([
		["Chỉ lặp lại 2 tuần thôi", "2027-01-06", 14],
		["2 tuần", "2027-01-06", 14],
		["đến cuối tuần sau", "2027-01-03", 11],
		["đến hết tuần sau", "2027-01-03", 11],
		["until end of next week", "2027-01-03", 11],
		["lặp đến 10/1", "2027-01-10", 18],
		["trong vòng hai tuần tiếp theo", "2027-01-05", 13],
		["chỉ 3 buổi", "2026-12-26", 3],
		["chỉ ba buổi thôi", "2026-12-26", 3],
		["only 3 sessions", "2026-12-26", 3],
		["cut 2 sessions", "2027-04-20", 118],
		["dừng lại", "2026-12-24", 1],
		["không lặp lại nữa", "2026-12-24", 1],
		["stop repeating", "2026-12-24", 1],
	])("%s", (text, last, n) => {
		expect(say(text).rest).toBe("");
		expect(left(text).at(-1)).toBe(last);
		expect(left(text)).toHaveLength(n);
	});
	it("changes the weekdays and skips days, as BYDAY and EXDATE do", () => {
		const week = days.slice(0, 14);
		expect(left("chỉ t2 t4 t6", 1, week)).toEqual(["2026-12-25", "2026-12-28", "2026-12-30", "2027-01-01", "2027-01-04", "2027-01-06"]);
		expect(left("trừ chủ nhật", 1, week)).toHaveLength(12);
		expect(left("nghỉ 25/12", 1, week)).toEqual(week.filter((d) => d !== "2026-12-25"));
		const mwf = left("chỉ t2 t4 t6", 1, week);
		expect(left("thêm chủ nhật", 1, mwf)).toEqual([...mwf, "2026-12-27", "2027-01-03"].sort());
	});
	it("grows on from the last sitting, and keeps a skipped day skipped", () => {
		const gap = days.slice(0, 14).filter((d) => d !== "2026-12-25");
		expect(left("thêm 1 tuần nữa", 1, gap)).toEqual([...gap, ...days.slice(14, 21)]);
		expect(left("add 2 sessions", 1, gap)).toEqual([...gap, ...days.slice(14, 16)]);
	});
	it("runs a length from this sitting once the first ones are over", () => {
		expect(left("chỉ 2 tuần", 30).at(-1)).toBe("2027-02-04");
	});
	it.each(["dời đến 25/12", "chuyển sang thứ 6", "6h sáng", "90 phút", "tối thứ 4 hoặc thứ 5", "cuối tuần sau", "sau buổi học", "chỉ buổi này"])("%s is about this sitting", (text) => {
		expect(say(text)).toMatchObject({ scope: "one", stop: false });
		expect(say(text).until).toBeUndefined();
	});
	it("starts, ends and counts together", () => {
		expect(left("bắt đầu từ thứ 2 tuần sau")[0]).toBe("2026-12-28");
		expect(say("bắt đầu từ thứ 2 tuần sau")).toMatchObject({ start: "2026-12-28", rest: "" });
		expect(say("từ thứ 2 tuần sau")).toMatchObject({ start: "2026-12-28" });
		expect(say("từ tuần sau 7h tối")).toMatchObject({ since: "2026-12-28", rest: "7h tối", scope: "following" });
		expect(left("từ 3/1 đến 20/1")).toEqual(days.filter((d) => d >= "2027-01-03" && d <= "2027-01-20"));
		expect(left("bắt đầu từ 1/1, 5 buổi")).toEqual(days.slice(8, 13));
		expect(left("chỉ t2 t4 t6, 6 buổi, bắt đầu từ 1/1")).toEqual(["2027-01-01", "2027-01-04", "2027-01-06", "2027-01-08", "2027-01-11", "2027-01-13"]);
		expect(say("3 buổi 45 phút lúc 6h sáng")).toMatchObject({ count: 3, rest: "45 phút lúc 6h sáng" });
		expect(say("bắt đầu lúc 7h tối")).toMatchObject({ scope: "one", rest: "bắt đầu lúc 7h tối" });
	});
	it("moves a short series whole when it starts after its last sitting, or before its first", () => {
		const five = days.slice(0, 7);
		expect(left("bắt đầu từ 5/1", 1, five)).toEqual(days.slice(12, 19));
		expect(seriesDays({ scope: "following", stop: false, rest: "", start: "2026-12-22" }, five, five[0])).toEqual(["2026-12-22", "2026-12-23", ...five]);
	});
	it("takes the time beside the series words", () => {
		expect(say("mỗi ngày 6h sáng đến hết tuần sau")).toMatchObject({ scope: "following", until: "2027-01-03", rest: "6h sáng", byday: [0, 1, 2, 3, 4, 5, 6] });
		expect(say("từ giờ 7h tối")).toMatchObject({ here: true, rest: "7h tối" });
	});
});

describe("seriesDays", () => {
	const days = ["2026-12-07", "2026-12-10", "2026-12-14", "2026-12-17", "2026-12-21", "2026-12-24", "2026-12-28", "2026-12-31"];
	const words = (over: object) => ({ scope: "following" as const, stop: false, rest: "", ...over });
	it("follows a count, a stop and a last day", () => {
		expect(seriesDays(words({ count: 10 }), days, days[2])).toEqual([...days, "2027-01-04", "2027-01-07"]);
		expect(seriesDays(words({ stop: true }), days, days[2])).toHaveLength(3);
		expect(seriesDays(words({ until: "2026-12-24" }), days, days[2])).toHaveLength(6);
		expect(seriesDays(words({}), days, days[2])).toEqual(days);
	});
	it("holds at most 120 sittings and one over, which the server refuses", () => {
		expect(seriesDays(words({ until: "2099-01-01" }), days, days[0])).toHaveLength(121);
	});
});
