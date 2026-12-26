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

describe("series words from the rule table", () => {
	const nov = new Date(2026, 10, 17, 10, 0);
	const iso = (day: number) => new Date(Date.UTC(2026, 10, day)).toISOString().slice(0, 10);
	const daily = Array.from({ length: 14 }, (_, i) => iso(18 + i));
	const mwf = ["2026-11-18", "2026-11-20", "2026-11-23", "2026-11-25", "2026-11-27", "2026-11-30", "2026-12-02", "2026-12-04", "2026-12-07"];
	const at = (text: string, days?: string[]) => seriesWords(text, nov, days ? { total: days.length, own: 1, days } : undefined);
	const left = (text: string, days = daily) => seriesDays(at(text, days), days, days[0]);
	const every = (n: number, unit: "day" | "week") => ({ n, unit });

	it.each<[string, object]>([
		["1 tuần 2 buổi", { scope: "following", byday: [1, 4], rest: "" }],
		["2 buổi/tuần", { scope: "following", byday: [1, 4], rest: "" }],
		["2 tuần 1 lần", { scope: "following", every: every(2, "week"), rest: "" }],
		["cách tuần", { scope: "following", every: every(2, "week"), rest: "" }],
		["every other week", { scope: "following", every: every(2, "week"), rest: "" }],
		["cách ngày", { scope: "following", every: every(2, "day"), rest: "" }],
		["2 ngày 1 lần", { scope: "following", every: every(2, "day"), rest: "" }],
		["every other day", { scope: "following", every: every(2, "day"), rest: "" }],
		["hàng tuần", { scope: "following", every: every(1, "week"), rest: "" }],
		["mỗi tuần", { scope: "following", every: every(1, "week"), rest: "" }],
		["weekly", { scope: "following", every: every(1, "week"), rest: "" }],
		["every week", { scope: "following", every: every(1, "week"), rest: "" }],
		["lặp mỗi tuần", { scope: "following", every: every(1, "week"), rest: "" }],
		["lặp lại hàng tuần", { scope: "following", every: every(1, "week"), rest: "" }],
		["mỗi tối", { scope: "following", every: every(1, "day"), rest: "tối" }],
		["mỗi sáng", { scope: "following", every: every(1, "day"), rest: "sáng" }],
		["every night", { scope: "following", every: every(1, "day"), rest: "night" }],
		["mỗi ngày", { scope: "following", every: every(1, "day"), byday: [0, 1, 2, 3, 4, 5, 6], rest: "" }],
		["t2 t4 t6 20h", { scope: "following", byday: [1, 3, 5], rest: "20h" }],
		["t2 t4 t6 7pm", { scope: "following", byday: [1, 3, 5], rest: "7pm" }],
		["thứ 2, 4 và 6 lúc 20h", { scope: "following", byday: [1, 3, 5], rest: "lúc 20h" }],
		["tất cả tuần sau", { scope: "following", rest: "tuần sau" }],
		["all next week", { rest: "next week" }],
		["until dec 5", { scope: "following", until: "2026-12-05", rest: "" }],
		["until december 20", { scope: "following", until: "2026-12-20", rest: "" }],
		["until 5 dec", { scope: "following", until: "2026-12-05", rest: "" }],
		["từ 25/11 đến 5/12 20h", { scope: "range", until: "2026-12-05", since: "2026-11-25", rest: "20h" }],
		["gia hạn 1 ngày", { scope: "one", rest: "gia hạn 1 ngày" }],
		["gia hạn 2 ngày", { scope: "one", rest: "gia hạn 2 ngày" }],
		["extend 2 days", { scope: "one", rest: "extend 2 days" }],
		["t2 19h, t4 20h", { scope: "one", rest: "t2 19h, t4 20h" }],
		["xóa tất cả", { scope: "one", stop: false, rest: "xóa tất cả" }],
		["delete all", { scope: "one", stop: false, rest: "delete all" }],
		["xóa các buổi sau", { stop: true, rest: "" }],
		["bỏ các buổi còn lại", { stop: true, rest: "" }],
		["delete the rest", { stop: true, rest: "" }],
		["hủy các buổi sau", { stop: true, rest: "" }],
	])("%s", (text, want) => {
		expect(at(text)).toMatchObject(want);
	});

	it("reads the day words of a sitting-less line", () => {
		expect(at("t2 19h, t4 20h").byday).toBeUndefined();
		expect(at("gia hạn 1 ngày").until).toBeUndefined();
		expect(at("gia hạn 2 ngày", daily).until).toBe("2026-12-03");
		expect(at("t2 23/11").byday).toBeUndefined();
		expect(at("t2 t4 t6 23/11").byday).toBeUndefined();
		expect(at("tất cả tuần sau").byday).toBeUndefined();
		expect(at("1 tuần 2 buổi").count).toBeUndefined();
		expect(at("2 tuần 1 lần").count).toBeUndefined();
	});

	it.each<[string, string[], string[]]>([
		["cách tuần", daily, ["2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22", "2026-11-30", "2026-12-01"]],
		["2 tuần 1 lần", daily, ["2026-11-18"]],
		["cách ngày", daily, ["2026-11-18", "2026-11-20", "2026-11-22", "2026-11-24", "2026-11-26", "2026-11-28", "2026-11-30"]],
		["every other day", daily, ["2026-11-18", "2026-11-20", "2026-11-22", "2026-11-24", "2026-11-26", "2026-11-28", "2026-11-30"]],
		["hàng tuần", daily, daily],
		["mỗi ngày", daily, daily],
		["t2 t4 t6 20h", daily, ["2026-11-18", "2026-11-20", "2026-11-23", "2026-11-25", "2026-11-27", "2026-11-30"]],
		["t2 t4 t6 7pm", daily, ["2026-11-18", "2026-11-20", "2026-11-23", "2026-11-25", "2026-11-27", "2026-11-30"]],
		["đổi t4 sang t5", mwf, ["2026-11-19", "2026-11-20", "2026-11-23", "2026-11-26", "2026-11-27", "2026-11-30", "2026-12-03", "2026-12-04", "2026-12-07"]],
	])("%s on a saved series", (text, base, want) => {
		expect(left(text, base)).toEqual(want);
	});

	it("keeps the weekday days of a series of several weekdays for an every-other-week", () => {
		expect(left("cách tuần", mwf)).toEqual(["2026-11-18", "2026-11-20", "2026-11-30", "2026-12-02", "2026-12-04"]);
	});

	it("moves a weekday of the series and leaves a line the series is not on", () => {
		expect(at("đổi t4 sang t5", mwf)).toMatchObject({ scope: "following", byday: [1, 4, 5], rest: "" });
		expect(at("chuyển t4 thành t5", mwf)).toMatchObject({ scope: "following", byday: [1, 4, 5], rest: "" });
		expect(at("dời thứ 4 sang thứ 5", mwf)).toMatchObject({ scope: "following", byday: [1, 4, 5], rest: "" });
		expect(at("move wed to thu", mwf)).toMatchObject({ scope: "following", byday: [1, 4, 5], rest: "" });
		expect(at("đổi t4 sang t5 7h tối", mwf)).toMatchObject({ byday: [1, 4, 5], rest: "7h tối" });
		expect(at("đổi t3 sang t5", mwf)).toMatchObject({ rest: "đổi t3 sang t5" });
		expect(at("đổi t3 sang t5", mwf).byday).toBeUndefined();
		expect(at("dời t4 này sang t5", mwf)).toMatchObject({ rest: "dời t4 này sang t5" });
		expect(at("dời t4 này sang t5", mwf).byday).toBeUndefined();
	});

	it("ends the series at Tết when it is skipped", () => {
		expect(at("nghỉ tết").skip).toEqual(["2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09", "2027-02-10"]);
	});

	it("skips today, tomorrow and tonight", () => {
		expect(at("nghỉ hôm nay").skip).toEqual(["2026-11-17"]);
		expect(at("bỏ hôm nay").skip).toEqual(["2026-11-17"]);
		expect(at("skip today").skip).toEqual(["2026-11-17"]);
		expect(at("nghỉ mai").skip).toEqual(["2026-11-18"]);
		expect(at("nghỉ tối nay").skip).toEqual(["2026-11-17"]);
	});

	it("skips an English month date", () => {
		expect(at("skip dec 25").skip).toEqual(["2026-12-25"]);
		expect(at("from nov 25", daily)).toMatchObject({ start: "2026-11-25", rest: "" });
		expect(at("starting december 1", daily)).toMatchObject({ start: "2026-12-01", rest: "" });
	});

	it("grows, skips and ends with the words on a series", () => {
		expect(left("2 more weeks").at(-1)).toBe("2026-12-15");
		expect(left("thêm 2 tuần")).toHaveLength(28);
		expect(left("2 tuần nữa").at(-1)).toBe("2026-12-15");
		expect(left("bỏ buổi đầu")[0]).toBe("2026-11-19");
		expect(left("skip the first one")).toHaveLength(13);
		expect(left("bỏ buổi cuối").at(-1)).toBe("2026-11-30");
		expect(left("skip the last one")).toHaveLength(13);
	});
});

describe("series words from the coordinator's cases", () => {
	const nov = new Date(2026, 10, 17, 10, 0);
	const six = ["2026-11-18", "2026-11-20", "2026-11-23", "2026-11-25", "2026-11-27", "2026-11-30"];
	const iso = (day: number) => new Date(Date.UTC(2026, 10, day)).toISOString().slice(0, 10);
	const daily = Array.from({ length: 14 }, (_, i) => iso(18 + i));
	const at = (text: string, days?: string[]) => seriesWords(text, nov, days ? { total: days.length, own: 1, days } : undefined);
	it("keeps the weekdays of a series on several for every other week", () => {
		expect(seriesDays(at("cách tuần", six), six, six[0])).toEqual(["2026-11-18", "2026-11-20", "2026-11-30"]);
		expect(seriesDays(at("cách tuần", daily), daily, daily[0])).toEqual([...daily.slice(0, 5), ...daily.slice(12)]);
	});
	it("reads a date in English as a day of its month", () => {
		expect(at("until nov 25")).toMatchObject({ until: "2026-11-25", rest: "" });
		expect(at("skip nov 25").skip).toEqual(["2026-11-25"]);
		expect(at("nghỉ mai").skip).toEqual(["2026-11-18"]);
	});
	it("drops the moved weekday from a daily series, which already has the new one", () => {
		expect(seriesDays(at("đổi t4 sang t5", daily), daily, daily[0])).toEqual(daily.filter((d) => d !== "2026-11-18" && d !== "2026-11-25"));
	});
});

it("extends a series that exists by a length, and takes a whole length from its first day", () => {
	const days = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"];
	const said = (line: string) => seriesWords(line, new Date(2026, 10, 17, 10), { days, total: 4, own: 1 }).until;
	expect(said("kéo dài 2 ngày")).toBe("2026-12-05");
	expect(said("kéo dài trong 2 tuần")).toBe("2026-12-13");
});
