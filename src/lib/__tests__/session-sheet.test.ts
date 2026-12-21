import { describe, expect, it } from "vitest";
import {
	dayOutside,
	durationQuicks,
	notBeforeChoice,
	notBeforeOf,
	onDay,
	prepProgress,
	prepTargets,
	sittingsFrom,
	sittingsOf,
	togglePart,
	windowsAfterTap,
	windowsOfParts,
} from "../session-sheet";

const TZ = "Asia/Ho_Chi_Minh";
// Wednesday 4 Nov 2026, 10:00 wall clock.
const now = new Date(2026, 10, 4, 10, 0);

describe("time of day parts", () => {
	it("lets several parts be picked and any time stand alone", () => {
		expect(togglePart([0], 2)).toEqual([2]);
		expect(togglePart([2], 3)).toEqual([2, 3]);
		expect(togglePart([2, 3], 2)).toEqual([3]);
		expect(togglePart([3], 3)).toEqual([0]);
		expect(togglePart([2, 3], 0)).toEqual([0]);
	});
	it("saves picked parts as their windows, any time as none", () => {
		expect(windowsOfParts([0])).toEqual([]);
		expect(windowsOfParts([1, 4])).toEqual(["MORNING", "NIGHT"]);
	});
	it("saves nothing when a tap changes no part", () => {
		expect(windowsAfterTap([0], 0)).toBeNull();
		expect(windowsAfterTap([2], 2)).toEqual([]);
		expect(windowsAfterTap([1, 4], 1)).toEqual(["NIGHT"]);
	});
});

describe("not before", () => {
	it("stores midnight of the chosen day in the user's zone, and none for any day", () => {
		expect(notBeforeOf("any", now, TZ)).toBeNull();
		expect(notBeforeOf("tomorrow", now, TZ)).toBe("2026-11-04T17:00:00.000Z");
	});
	it.each([
		["2026-11-03T17:00:00.000Z", "today"],
		["2026-11-04T17:00:00.000Z", "tomorrow"],
		["2026-11-08T17:00:00.000Z", "nextWeek"],
		["2026-11-06T03:00:00.000Z", "any"],
		[null, "any"],
	])("a stored %s reads back as %s", (stored, want) => {
		expect(notBeforeChoice(stored, now, TZ)).toBe(want);
	});
});

describe("day against the deadline and earliest start", () => {
	const day = (d: number) => new Date(2026, 10, d, 9);
	it.each([
		["after the deadline day", 7, null, new Date(2026, 10, 6, 18), "late"],
		["on the deadline day", 6, null, new Date(2026, 10, 6, 18), null],
		["before the earliest start day", 4, day(5), null, "early"],
		["on the earliest start day", 5, day(5), null, null],
	])("%s -> %s", (_, d, notBefore, deadline, want) => {
		expect(dayOutside(day(d), notBefore, deadline)).toBe(want);
	});
	it("rolls minutes past midnight into the next day", () => {
		expect(onDay(new Date(2026, 10, 4), 25 * 60)).toEqual(new Date(2026, 10, 5, 1, 0));
	});
});

describe("split and duration", () => {
	it("caps a sitting at four hours and a total at forty", () => {
		expect(durationQuicks(false).map((q) => q.value)).toEqual([30, 60, 120, 240]);
		expect(durationQuicks(true).at(-1)?.value).toBe(2400);
	});
	it.each([
		[120, null], // two hours is one sitting
		[121, 2],
		[270, 3],
	])("a total of %i minutes is %s sittings", (total, want) => {
		expect(sittingsOf(total)).toBe(want);
	});
});

describe("prep", () => {
	const row = (id: string, type: "LECTURE" | "EXAM" | "TASK", start: string | null, durationMinutes = 60) =>
		({ id, type, scheduledStartTime: start, durationMinutes }) as never;

	it("offers upcoming lectures and exams, soonest first, and leaves out the past, tasks and unset", () => {
		const got = prepTargets(
			[
				row("late", "EXAM", "2026-11-09T02:00:00.000Z"),
				row("past", "LECTURE", "2026-11-01T02:00:00.000Z"),
				row("task", "TASK", "2026-11-05T02:00:00.000Z"),
				row("soon", "LECTURE", "2026-11-05T02:00:00.000Z"),
				row("unset", "EXAM", null),
			],
			now,
		);
		expect(got.map((s) => s.id)).toEqual(["soon", "late"]);
	});
	it("counts a sitting done once it ends before now", () => {
		const got = prepProgress(
			[row("a", "TASK", "2026-11-04T01:00:00.000Z", 60), row("b", "TASK", "2026-11-04T08:30:00.000Z", 60), row("c", "TASK", "2026-11-06T01:00:00.000Z", 60)],
			new Date("2026-11-04T10:00:00.000Z"),
		);
		expect(got).toEqual({ done: 2, total: 3 });
	});
	it("orders sittings by start and takes the ids from the chosen one on", () => {
		const sittings = [
			{ id: "c", scheduledStartTime: "2026-11-06T01:00:00.000Z" },
			{ id: "u", scheduledStartTime: null },
			{ id: "a", scheduledStartTime: "2026-11-04T01:00:00.000Z" },
			{ id: "b", scheduledStartTime: "2026-11-05T01:00:00.000Z" },
		];
		expect(sittingsFrom(sittings, "b")).toEqual({ all: ["a", "b", "c", "u"], following: ["b", "c", "u"] });
	});
});
