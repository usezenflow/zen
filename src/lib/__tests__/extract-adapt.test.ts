import { zonedWallClockToUtc } from "@/core";
import type { ReaderItem as Item } from "@/shared";
import { describe, expect, it } from "vitest";
import { fallbackItem, parseStamp, prepTaskOf, understoodOfItem } from "@/lib/extract/adapt";
import { deadlineOf, fixedStartOf } from "@/lib/extract/placement";
import { buildItems, fixedTypeOf } from "@/lib/palette/items";

const TZ = "Asia/Ho_Chi_Minh";

const item = (over: Partial<Item>): Item => ({
	type: "ASSIGNMENT",
	title: "Bài tập lớn",
	durationMinutes: 90,
	confidence: 1,
	inferred: [],
	flags: [],
	alternatives: [],
	evidence: "",
	checked: true,
	...over,
});

describe("fallbackItem", () => {
	it.each([
		[59, 59],
		[60, 60],
		[61, 60], // titles cap at MAX_TITLE_LENGTH (60)
	])("a %i character text gives a title of %i", (len, want) => {
		expect(fallbackItem("x".repeat(len)).title).toHaveLength(want);
	});
	it("is a 90 minute task with no deadline", () => {
		const u = understoodOfItem(fallbackItem("ừm để mai tính tiếp nha"), TZ);
		expect(u).toMatchObject({ minutes: 90, minutesInferred: true });
		expect(u.day).toBeUndefined();
	});
});

describe("parseStamp", () => {
	it.each([
		["YYYY-MM-DD HH:mm", "2026-11-14 07:30"],
		["ISO 8601", new Date(2026, 10, 14, 7, 30).toISOString()],
	])("reads %s as 14 November at 07:30", (_, stamp) => {
		const res = parseStamp(stamp, TZ);
		expect([res.day.getFullYear(), res.day.getMonth(), res.day.getDate()]).toEqual([2026, 10, 14]);
		expect(res.time).toBe(450);
	});
});

describe("understoodOfItem", () => {
	it("keeps an assignment with a start fixed at that time", () => {
		const u = understoodOfItem(item({ startsAt: "2026-11-14 07:30" }), TZ);
		expect(u).toMatchObject({ kind: "assignment", fixed: true, time: 450 });
	});
	it("keeps an assignment with only a deadline as an assignment with a day", () => {
		const u = understoodOfItem(item({ durationMinutes: 60, deadline: "2026-11-20 23:59", confidence: 0.9 }), TZ);
		expect(u.kind).toBe("assignment");
		expect(u.day).toBeDefined();
	});
	it("sends an assignment through buildItems as an assignment with a scheduled start", () => {
		const u = understoodOfItem(item({ startsAt: "2026-11-14 07:30" }), TZ);
		const now = new Date(2026, 10, 5, 9, 0);
		const type = fixedTypeOf(u.kind!);
		const start = fixedStartOf(u);
		const built = buildItems([{ title: u.title, minutes: u.minutes, type, ...(start ? { start } : {}) }], now);
		expect(built!.items[0].type).toBe("ASSIGNMENT");
		expect((built!.items[0] as { scheduledStartTime?: string }).scheduledStartTime).toBeDefined();
	});
});

describe("a start and a deadline", () => {
	const pinned = (startsAt: string) => item({ startsAt, deadline: "2026-11-20 23:59", durationMinutes: 120, title: "Đồ án" });

	it("keeps the deadline next to the start", () => {
		const u = understoodOfItem(pinned("2026-11-14 14:00"), TZ);
		expect(fixedStartOf(u)?.getHours()).toBe(14);
		expect(deadlineOf(u, new Date(2026, 10, 1))?.getDate()).toBe(20);
	});
	it("keeps a 14:00 start through the timezone round trip", () => {
		const iso = zonedWallClockToUtc(new Date(2026, 10, 14, 14, 0), TZ).toISOString();
		const u = understoodOfItem(pinned(iso), TZ);
		expect(u.time).toBe(14 * 60);
		expect(fixedStartOf(u)?.getHours()).toBe(14);
	});
});

describe("prepTaskOf", () => {
	const prep = { title: "Ôn thi", steps: ["a", "b"], workMinutes: 100, startDays: 3 };
	const now = new Date("2030-01-01T00:00:00Z");
	const exam = new Date("2030-01-07T00:30:00Z");
	it("is due 12 hours before the exam, starts startDays before it, on the 30 minute grid", () => {
		expect(prepTaskOf(prep, { start: exam, examId: "e" }, now, TZ)).toMatchObject({
			prepForSessionId: "e",
			deadline: "2030-01-06T12:30:00.000Z",
			notBefore: "2030-01-04T00:30:00.000Z",
			durationMinutes: 90,
		});
	});
	it("starts now when startDays reaches back past now", () => {
		expect(prepTaskOf({ ...prep, startDays: 30 }, { start: exam, examId: "e" }, now, TZ)?.notBefore).toBe(now.toISOString());
	});
	it("with no exam time is due at 00:00 of its day and tied to nothing", () => {
		const task = prepTaskOf(prep, { day: "2030-01-07" }, now, TZ);
		expect(task?.deadline).toBe("2030-01-06T17:00:00.000Z");
		expect(task).not.toHaveProperty("prepForSessionId");
	});
	it("gives nothing once the deadline has passed", () => {
		expect(prepTaskOf(prep, { day: "2029-12-31" }, now, TZ)).toBeUndefined();
	});
});
