import type { Session } from "@/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { isDueMark, itemMeta, kindOf, spansDay } from "../home/kind";
import { setLanguage } from "../i18n";

beforeEach(() => setLanguage("vi"));

const base = { id: "s", title: "x", type: "TASK", prepForSessionId: null } as unknown as Session;

describe("kindOf", () => {
	it.each([
		["LECTURE", "lec"],
		["ASSIGNMENT", "asg"],
		["EXAM", "exam"],
		["HOLIDAY", "hol"],
		["TASK", "task"],
		["DND", "dnd"],
	] as const)("maps %s to %s", (type, kind) => {
		expect(kindOf({ ...base, type } as Session)).toBe(kind);
	});

	it("marks a task that prepares an exam as study", () => {
		expect(kindOf({ ...base, prepForSessionId: "exam-1" } as Session)).toBe("study");
	});
});

describe("itemMeta", () => {
	const at = (hm: string, extra: Partial<Session>) => ({ ...base, scheduledStartTime: `2026-11-03T${hm}:00Z`, durationMinutes: 60, ...extra }) as Session;

	it("names the room of a class, an exam, a due date and a day off", () => {
		expect(itemMeta(at("13:00", { type: "LECTURE", location: "PM.03" }), [], "UTC")).toBe("Phòng PM.03");
		expect(itemMeta(at("07:30", { type: "EXAM", location: "A1.02", examFormat: "Tự luận" }), [], "UTC")).toBe("Phòng A1.02, tự luận");
		expect(itemMeta(at("23:59", { type: "ASSIGNMENT", source: "LMS" }), [], "UTC")).toBe("LMS");
		expect(itemMeta(at("23:59", { type: "ASSIGNMENT", source: "USER" }), [], "UTC")).toBe("");
		expect(itemMeta(at("00:00", { type: "HOLIDAY" }), [], "UTC")).toBe("Cả ngày");
	});

	it("numbers a prep sitting and a series sitting among their siblings", () => {
		const first = at("09:00", { id: "a", prepForSessionId: "e1" });
		const second = at("10:00", { id: "b", prepForSessionId: "e1" });
		expect(itemMeta(second, [first, second], "UTC")).toBe("Buổi 2/2");
		const one = at("09:00", { id: "a", seriesId: "x" });
		const two = at("10:00", { id: "b", seriesId: "x" });
		expect(itemMeta(one, [one, two], "UTC")).toBe("Buổi 1/2");
	});

	it("falls back to the length", () => expect(itemMeta(at("09:00", { durationMinutes: 90 }), [], "UTC")).toBe("90 phút"));

	it("names the other end of a sitting past midnight", () => {
		const late = at("23:00", { id: "a", durationMinutes: 120, prepForSessionId: "e1" });
		const sibs = [late, at("09:00", { id: "b", prepForSessionId: "e1" })];
		expect(itemMeta(late, sibs, "UTC", "2026-11-03")).toBe("Đến 01:00 T4, buổi 2/2");
		expect(itemMeta(late, sibs, "UTC", "2026-11-04")).toBe("Từ 23:00 T3, buổi 2/2");
	});
});

describe("spansDay", () => {
	const late = { ...base, scheduledStartTime: "2026-11-03T23:00:00Z", durationMinutes: 120 } as Session;
	it("shows on its day and the next when it runs past midnight", () => {
		expect(spansDay(late, "2026-11-03", "UTC")).toBe(true);
		expect(spansDay(late, "2026-11-04", "UTC")).toBe(true);
		expect(spansDay(late, "2026-11-05", "UTC")).toBe(false);
	});
	it("stays on one day when it ends at 24:00", () => {
		expect(spansDay({ ...late, durationMinutes: 60 }, "2026-11-04", "UTC")).toBe(false);
	});
});

describe("isDueMark", () => {
	const mk = (extra: Partial<Session>) => ({ type: "ASSIGNMENT", deadline: null, scheduledStartTime: "2026-11-03T09:00:00Z", ...extra }) as Session;
	it("is a due marker without a deadline or when the start is the deadline", () => {
		expect(isDueMark(mk({}))).toBe(true);
		expect(isDueMark(mk({ deadline: "2026-11-03T09:00:00Z" }))).toBe(true);
	});
	it("is a work slot when placed before its deadline, and never for a task", () => {
		expect(isDueMark(mk({ deadline: "2026-11-05T09:00:00Z" }))).toBe(false);
		expect(isDueMark(mk({ type: "TASK" }))).toBe(false);
	});
});
