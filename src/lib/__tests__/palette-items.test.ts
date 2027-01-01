import type { CreateSessionInput } from "@/shared";
import { MAX_SITTING_MINUTES } from "@/shared";
import { describe, expect, it, vi } from "vitest";
import type { BulkCreateItemResult } from "@/api/bulk";
import { MAX_BULK_SESSIONS } from "@/api/bulk";
import {
	buildItems,
	bulkInChunks,
	createdLines,
	DEFAULT_DEADLINE_DAYS,
	defaultDeadline,
	type Line,
	type LineSource,
	repeatLines,
	resultsFor,
	sittingsOf,
} from "../palette/items";

const now = new Date(2026, 9, 27, 10, 0);
const day = 86_400_000;
const min = (m: number) => new Date(now.getTime() + m * 60_000);
const deadlineOf = (i: object) => Date.parse((i as { deadline: string }).deadline);

describe("buildItems deadline", () => {
	it("the default deadline is 7 days", () => {
		expect(DEFAULT_DEADLINE_DAYS).toBe(7);
	});
	it.each([
		["29 days out", 29, 29],
		["60 days out", 60, 60],
		["exactly 120 days out", 120, 120],
		["121 days out", 121, 120], // capped
	])("a deadline %s keeps %d days", (_, days, want) => {
		const r = buildItems([{ title: "Đồ án", deadline: new Date(now.getTime() + days * day), minutes: 60 }], now)!;
		const cap = new Date(now.getTime() + 119 * day).setHours(23, 59, 0, 0);
		expect(deadlineOf(r.items[0])).toBe(want === 120 ? cap : now.getTime() + want * day);
	});
	it("a bare title is a task due at the default deadline", () => {
		expect(buildItems([{ title: "Toán" }], now)!.items[0]).toMatchObject({ type: "TASK", title: "Toán" });
		expect(deadlineOf(buildItems([{ title: "Toán" }], now)!.items[0])).toBe(defaultDeadline(now).getTime());
	});
});

describe("buildItems length", () => {
	it.each([
		["20 minutes to the deadline", 20, 60, 20],
		["29 minutes to the deadline", 29, 60, 25],
		["60 minutes to the deadline", 60, 600, 600],
	])("a task with %s is %i in, sized %i", (_, toDeadline, minutes, want) => {
		const r = buildItems([{ title: "Nộp", deadline: min(toDeadline), minutes }], now)!;
		expect(r.items[0].durationMinutes).toBe(want);
	});
	it("a length at the cap is not split", () => {
		expect(buildItems([{ title: "Toán", minutes: MAX_SITTING_MINUTES }], now)!.items).toHaveLength(1);
	});
	it("a long task goes out whole for the server to shrink", () => {
		const r = buildItems([{ title: "Toán", minutes: 900, deadline: min(13 * 60) }], now)!;
		expect(r.items).toMatchObject([{ durationMinutes: 900 }]);
	});
	it.each<[string, Line, number | undefined, LineSource]>([
		["bare title", { title: "Toán" }, undefined, { lengthSource: "default", deadlineDefaulted: true }],
		["learned length", { title: "Toán" }, 180, { lengthSource: "usual", deadlineDefaulted: true }],
		["typed length", { title: "Toán", minutes: 30 }, 180, { lengthSource: "typed", deadlineDefaulted: true }],
		["model's estimate", { title: "Toán", minutes: 900, minutesInferred: true }, 90, { lengthSource: "default", deadlineDefaulted: true }],
		["typed deadline", { title: "Toán", deadline: new Date(2026, 10, 3) }, undefined, { lengthSource: "default", deadlineDefaulted: false }],
		["exam", { title: "Thi", type: "EXAM", start: new Date(2026, 10, 2, 8) }, undefined, { lengthSource: "default", deadlineDefaulted: false }],
	])("the source of a %s", (_, line, usual, source) => {
		expect(buildItems([line], now, () => usual)!.sources).toEqual([source]);
	});
	it.each([
		["learned length, no typed one", { title: "Toán" }, 90, 90],
		["typed length over learned", { title: "Toán", minutes: 30 }, 90, 30],
		["typed length with nothing learned", { title: "Toán", minutes: 30 }, undefined, 30],
		["model's estimate over learned", { title: "Toán", minutes: 900, minutesInferred: true }, 90, 900],
	])("%s -> %i minutes", (_, line, usual, want) => {
		expect(buildItems([line], now, () => usual)!.items[0].durationMinutes).toBe(want);
	});
});

describe("buildItems types", () => {
	it("a fixed type with no start goes out as a task the engine places", () => {
		expect(buildItems([{ title: "Thi", type: "EXAM" }], now).items[0]).toMatchObject({ type: "TASK", durationMinutes: 90 });
	});
	it("a fixed type with a start keeps its type and time", () => {
		const start = new Date(2026, 9, 30, 8);
		expect(buildItems([{ title: "Thi", type: "EXAM", start }], now)!.items[0]).toMatchObject({
			type: "EXAM",
			durationMinutes: 120,
			scheduledStartTime: start.toISOString(),
		});
	});
	it("a timetable line with a start keeps its weekly rrule", () => {
		const start = new Date(2026, 9, 26, 8);
		expect(buildItems([{ title: "Toán", type: "LECTURE", start, rrule: "FREQ=WEEKLY;BYDAY=MO" }], now)!.items[0]).toMatchObject({
			type: "LECTURE",
			rrule: "FREQ=WEEKLY;BYDAY=MO",
		});
	});
	it("an exam line with a start drops the rrule", () => {
		const start = new Date(2026, 9, 26, 8);
		const item = buildItems([{ title: "Thi", type: "EXAM", start, rrule: "FREQ=WEEKLY;BYDAY=MO" }], now)!.items[0];
		expect(item).not.toHaveProperty("rrule");
	});
	it("a task or assignment with a start goes out pinned, with its deadline", () => {
		const start = new Date(2026, 9, 28, 14);
		const deadline = new Date(2026, 10, 3, 23, 59);
		const r = buildItems([{ title: "Đồ án", type: "ASSIGNMENT", start, deadline, minutes: 120 }], now)!;
		expect(r.items).toEqual([
			expect.objectContaining({
				type: "ASSIGNMENT",
				durationMinutes: 120,
				scheduledStartTime: start.toISOString(),
				deadline: deadline.toISOString(),
			}),
		]);
	});
	it("carries window, notBefore, and the asked parts", () => {
		const notBefore = new Date(2026, 9, 28);
		const r = buildItems([{ title: "Lý", windows: ["MORNING"], notBefore, parts: 2, minutes: 360 }], now)!;
		expect(r.items[0]).toMatchObject({ windows: ["MORNING"], notBefore: notBefore.toISOString(), parts: 2 });
	});
	it("passes the user's sitting edits through as minutes and starts", () => {
		const at = new Date(2026, 9, 28, 9);
		const r = buildItems([{ title: "Đồ án", minutes: 360, parts: 3, blocks: [{ minutes: 60 }, { minutes: 90, notBefore: at }] }], now)!;
		expect(r.items[0]).toMatchObject({ blocks: [{ minutes: 60 }, { minutes: 90, notBefore: at.toISOString() }] });
	});
	it("rows of one recurring plan share the plan key", () => {
		const rows = [0, 1].map((k) => ({ title: "Đọc", deadline: new Date(2026, 9, 27 + k, 23, 59), planKey: "recur0" }));
		expect(buildItems(rows, now)!.items.map((i) => i.planKey)).toEqual(["recur0", "recur0"]);
	});
	it("sends one item per line, with the line index as owner", () => {
		const r = buildItems([{ title: "Lý" }, { title: "Toán", minutes: 600, deadline: new Date(now.getTime() + 5 * day) }], now)!;
		expect(r.owner).toEqual([0, 1]);
	});
});

describe("bulkInChunks", () => {
	const items = (n: number) =>
		buildItems(
			Array.from({ length: n }, (_, i) => ({ title: `t${i}` })),
			now,
		).items;
	const send = (chunk: CreateSessionInput[]) => ({
		results: chunk.map((_, i) => ({ index: i, status: "CREATED" as const, id: `${i}`, scheduledStartTime: null })),
	});
	it.each([
		[MAX_BULK_SESSIONS, [MAX_BULK_SESSIONS]],
		[MAX_BULK_SESSIONS + 1, [MAX_BULK_SESSIONS, 1]],
	])("%i items are sent in groups %j", async (n, groups) => {
		const fn = vi.fn(async (chunk: CreateSessionInput[]) => send(chunk));
		const results = await bulkInChunks(items(n), fn);
		expect(fn.mock.calls.map(([c]) => c.length)).toEqual(groups);
		expect(results).toHaveLength(n);
		expect(results.at(-1)).toMatchObject({ index: n - 1 });
	});
});

describe("bulkInChunks when a group fails", () => {
	const items = buildItems(
		Array.from({ length: MAX_BULK_SESSIONS + 1 }, (_, i) => ({ title: `t${i}` })),
		now,
	).items;
	it("keeps the saved group and reports the failed one", async () => {
		const fn = vi
			.fn()
			.mockImplementationOnce(async (chunk: unknown[]) => ({ results: chunk.map((_, index) => ({ index, status: "CREATED", id: `${index}`, scheduledStartTime: null })) }))
			.mockRejectedValueOnce(new Error("down"));
		const results = await bulkInChunks(items, fn);
		expect(results.filter((r) => r.status === "CREATED")).toHaveLength(MAX_BULK_SESSIONS);
		expect(results.at(-1)).toMatchObject({ index: MAX_BULK_SESSIONS, status: "ERROR" });
	});
	it("throws when nothing was saved", async () => {
		await expect(bulkInChunks(items, vi.fn().mockRejectedValue(new Error("down")))).rejects.toThrow("down");
	});
});

describe("results and repeats", () => {
	const results: BulkCreateItemResult[] = [
		{ index: 0, status: "CREATED", id: "a", scheduledStartTime: null },
		{ index: 1, status: "ERROR", code: "X", message: "no" },
		{ index: 2, status: "CREATED", id: "c", scheduledStartTime: null },
	];
	it("maps results back to lines", () => {
		expect(resultsFor(results, 1).map((r) => r.index)).toEqual([1]);
		expect([...createdLines(results)]).toEqual([0, 2]);
	});
	it("drops a same-title line on the same day at another time", () => {
		const p = (index: number, proposedStart: string): BulkCreateItemResult => ({
			index,
			status: "PROPOSED",
			proposedStart,
			proposedEnd: null,
			timezone: "UTC",
		});
		const r = [p(0, "2026-11-04T09:00:00"), p(1, "2026-11-04T19:00:00"), p(2, "2026-11-11T09:00:00")];
		expect([...repeatLines(["A", " a ", "A"], r)]).toEqual([1]);
	});
});

describe("buildItems guessed length", () => {
	const due = min(90);
	const len = (line: Line, median?: (t: string) => number | undefined) =>
		(buildItems([line], now, median).items[0] as { durationMinutes: number }).durationMinutes;
	it("is capped by the stated deadline, floored to 30 minutes", () => {
		expect(len({ title: "Báo cáo", minutes: 270, minutesInferred: true, deadline: due })).toBe(90);
	});
	it("starts at now when urgent: cut to the 5 minutes left, rounded down", () => {
		const at = new Date(2026, 9, 27, 21, 6);
		const r = buildItems([{ title: "Nộp", minutes: 60, minutesInferred: true, deadline: new Date(2026, 9, 27, 22, 0) }], at);
		expect(r.items[0]).toMatchObject({ durationMinutes: 50 });
	});
	it("is not replaced by the learned median", () => {
		expect(len({ title: "Báo cáo", minutes: 270, minutesInferred: true, deadline: due }, () => 60)).toBe(90);
	});
	it("is not capped when typed", () => {
		expect(len({ title: "Báo cáo", minutes: 270, deadline: due })).toBe(270);
	});
});

describe("buildItems durationGuessed", () => {
	const flag = (line: Line, type: "ASSIGNMENT" | "TASK" = "ASSIGNMENT") =>
		(buildItems([{ ...line, type }], now).items[0] as { durationGuessed?: boolean }).durationGuessed;
	it.each(["ASSIGNMENT", "TASK"] as const)("marks a guessed or default %s length", (type) => {
		expect(flag({ title: "Lab", minutes: 270, minutesInferred: true }, type)).toBe(true);
		expect(flag({ title: "Lab" }, type)).toBe(true);
	});
	it.each(["ASSIGNMENT", "TASK"] as const)("leaves it out for a typed or edited %s length", (type) => {
		expect(flag({ title: "Lab", minutes: 60 }, type)).toBeUndefined();
		expect(flag({ title: "Lab", minutes: 60, minutesInferred: false }, type)).toBeUndefined();
	});
});

describe("sittings of a preview", () => {
	// 09:00 to 10:30 and 14:00 to 14:30 on the user's wall clock.
	const wall = [
		{ start: new Date(2026, 11, 21, 9, 0), end: new Date(2026, 11, 21, 10, 30) },
		{ start: new Date(2026, 11, 22, 14, 0), end: new Date(2026, 11, 22, 14, 30) },
	];
	it("Ho Chi Minh (UTC+7) sends the UTC instants with each length on the grid", () => {
		expect(sittingsOf(wall, "Asia/Ho_Chi_Minh")).toEqual([
			{ start: "2026-12-21T02:00:00.000Z", durationMinutes: 90 },
			{ start: "2026-12-22T07:00:00.000Z", durationMinutes: 30 },
		]);
	});
	it("New York (UTC-5 in winter) shifts the instants the other way", () => {
		expect(sittingsOf(wall, "America/New_York")).toEqual([
			{ start: "2026-12-21T14:00:00.000Z", durationMinutes: 90 },
			{ start: "2026-12-22T19:00:00.000Z", durationMinutes: 30 },
		]);
	});
	const sittings = sittingsOf(wall, "Asia/Ho_Chi_Minh");
	it("a flexible item carries them", () => {
		const [item] = buildItems([{ title: "Read", minutes: 120, sittings }], now).items;
		expect((item as { sittings?: unknown }).sittings).toEqual(sittings);
	});
	it("a pinned item drops them: the server rejects a start with sittings", () => {
		const [item] = buildItems([{ title: "Read", minutes: 120, start: min(600), sittings }], now).items;
		expect(item).not.toHaveProperty("sittings");
	});
});

describe("buildItems sittingMinutes", () => {
	const sent = (line: Line) => (buildItems([{ ...line, type: "TASK" }], now).items[0] as { sittingMinutes?: number }).sittingMinutes;
	it("forwards the reader's sitting length", () => {
		expect(sent({ title: "Leetcode", minutes: 360, sittingMinutes: 120 })).toBe(120);
	});
	it("sends none when the reader gave none", () => {
		expect(sent({ title: "Leetcode", minutes: 360 })).toBeUndefined();
	});
	it("drops it when an urgent line is capped below it", () => {
		const urgent = new Date(now.getTime() + 20 * 60_000);
		expect(sent({ title: "Leetcode", minutes: 360, sittingMinutes: 120, deadline: urgent })).toBeUndefined();
	});
	it("drops it when the length is edited below it", () => {
		expect(sent({ title: "Leetcode", minutes: 60, sittingMinutes: 120 })).toBeUndefined();
	});
});
