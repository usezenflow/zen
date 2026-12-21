import { describe, expect, it } from "vitest";
import { addMonths, dateKey, getMonthGridDays, groupSessionsByDate, isContinuationEntry, isOutsideMonth, monthLabel, sessionWindows } from "../month-date-math";

describe("getMonthGridDays", () => {
	it("pads June 2026 (starts on a Monday) to a Monday-first 5-week grid", () => {
		// June 1 2026 is a Monday, June 30 a Tuesday — no leading padding, 5
		// trailing days from July needed to complete the last week (5 rows).
		const days = getMonthGridDays(new Date(2026, 5, 15));
		expect(days).toHaveLength(35);
		expect(days[0]).toEqual(new Date(2026, 5, 1));
		expect(days[days.length - 1]).toEqual(new Date(2026, 6, 5));
	});

	it("pads a month that doesn't start on Monday on both ends", () => {
		// February 2026: Feb 1 is a Sunday, Feb 28 a Saturday — needs both
		// leading (Jan 26-31) and trailing (Mar 1) days to complete whole weeks.
		const days = getMonthGridDays(new Date(2026, 1, 10));
		expect(days).toHaveLength(35);
		expect(days[0]).toEqual(new Date(2026, 0, 26));
		expect(days[days.length - 1]).toEqual(new Date(2026, 2, 1));
	});

	it("pads a month that needs a full 6th week (42-day grid)", () => {
		// August 2026: Aug 1 is a Saturday, Aug 31 a Monday — leading Jul 27-31
		// plus a full trailing week (Sep 1-6) push it to 6 weeks.
		const days = getMonthGridDays(new Date(2026, 7, 15));
		expect(days).toHaveLength(42);
		expect(days[0]).toEqual(new Date(2026, 6, 27));
		expect(days[days.length - 1]).toEqual(new Date(2026, 8, 6));
	});
});

describe("isOutsideMonth", () => {
	it("flags leading/trailing adjacent-month days", () => {
		const june = new Date(2026, 5, 15);
		expect(isOutsideMonth(new Date(2026, 4, 31), june)).toBe(true); // May 31
		expect(isOutsideMonth(new Date(2026, 6, 1), june)).toBe(true); // Jul 1
		expect(isOutsideMonth(new Date(2026, 5, 1), june)).toBe(false); // Jun 1
		expect(isOutsideMonth(new Date(2026, 5, 30), june)).toBe(false); // Jun 30
	});
});

describe("dateKey / monthLabel / addMonths", () => {
	it("adds/subtracts calendar months", () => {
		expect(monthLabel(addMonths(new Date(2026, 5, 15), 1))).toBe("July 2026");
		expect(monthLabel(addMonths(new Date(2026, 5, 15), -1))).toBe("May 2026");
		expect(monthLabel(addMonths(new Date(2026, 0, 15), -1))).toBe("December 2025");
	});
});

describe("groupSessionsByDate", () => {
	const tz = "UTC";
	function task(id: string, scheduledStartTime: string | null, durationMinutes = 60) {
		return { id, scheduledStartTime, durationMinutes };
	}

	it("groups plans by their user-tz scheduled day", () => {
		const tasks = [task("a", "2026-06-15T09:00:00.000Z"), task("b", "2026-06-15T14:30:00.000Z"), task("c", "2026-06-16T09:00:00.000Z")];
		const grouped = groupSessionsByDate(tasks, tz);
		expect(grouped.get("2026-06-15")?.map((t) => t.id)).toEqual(["a", "b"]);
		expect(grouped.get("2026-06-16")?.map((t) => t.id)).toEqual(["c"]);
		expect(grouped.size).toBe(2);
	});

	it("omits unplaced plans (null scheduledStartTime)", () => {
		const tasks = [task("a", null), task("b", "2026-06-15T09:00:00.000Z")];
		const grouped = groupSessionsByDate(tasks, tz);
		expect(grouped.size).toBe(1);
		expect(grouped.get("2026-06-15")?.map((t) => t.id)).toEqual(["b"]);
	});

	it("reasons in the given timezone, not UTC", () => {
		// 2026-06-15T23:30:00Z is already 2026-06-16 local in UTC+2.
		const tasks = [task("a", "2026-06-15T23:30:00.000Z")];
		const grouped = groupSessionsByDate(tasks, "Europe/Berlin");
		expect(grouped.has("2026-06-16")).toBe(true);
		expect(grouped.has("2026-06-15")).toBe(false);
	});

	it("sorts each day ascending by start time, whatever order the API returned", () => {
		const tasks = [task("noon", "2026-06-15T12:00:00.000Z"), task("evening", "2026-06-15T19:45:00.000Z"), task("dawn", "2026-06-15T06:15:00.000Z")];
		const grouped = groupSessionsByDate(tasks, tz);
		expect(grouped.get("2026-06-15")?.map((t) => t.id)).toEqual(["dawn", "noon", "evening"]);
	});

	it("sorts every day independently", () => {
		const tasks = [
			task("d16-late", "2026-06-16T18:00:00.000Z"),
			task("d15-late", "2026-06-15T18:00:00.000Z"),
			task("d16-early", "2026-06-16T08:00:00.000Z"),
			task("d15-early", "2026-06-15T08:00:00.000Z"),
		];
		const grouped = groupSessionsByDate(tasks, tz);
		expect(grouped.get("2026-06-15")?.map((t) => t.id)).toEqual(["d15-early", "d15-late"]);
		expect(grouped.get("2026-06-16")?.map((t) => t.id)).toEqual(["d16-early", "d16-late"]);
	});

	it("keeps API order for plans sharing a start time (stable sort)", () => {
		const tasks = [task("first", "2026-06-15T09:00:00.000Z"), task("second", "2026-06-15T09:00:00.000Z"), task("third", "2026-06-15T09:00:00.000Z")];
		const grouped = groupSessionsByDate(tasks, tz);
		expect(grouped.get("2026-06-15")?.map((t) => t.id)).toEqual(["first", "second", "third"]);
	});

	it("sorts in user-tz order across a UTC day boundary", () => {
		// Both land on 2026-06-16 in UTC+2; the 23:30Z one is 01:30 local and so
		// must sort *before* the 08:00Z (10:00 local) task, even though its raw
		// UTC timestamp is later in the string sense only by date.
		const tasks = [task("morning", "2026-06-16T08:00:00.000Z"), task("just-after-midnight", "2026-06-15T23:30:00.000Z")];
		const grouped = groupSessionsByDate(tasks, "Europe/Berlin");
		expect(grouped.get("2026-06-16")?.map((t) => t.id)).toEqual(["just-after-midnight", "morning"]);
	});

	describe("sessions crossing midnight", () => {
		it("adds a continuation entry to the next day's bucket for a plan spanning 11pm-1am", () => {
			// 2026-06-15T23:00Z + 120min = 2026-06-16T01:00Z.
			const tasks = [task("overnight", "2026-06-15T23:00:00.000Z", 120)];
			const grouped = groupSessionsByDate(tasks, tz);

			expect(grouped.get("2026-06-15")?.map((t) => t.id)).toEqual(["overnight"]);
			expect(grouped.get("2026-06-16")?.map((t) => t.id)).toEqual(["overnight"]);

			const startEntry = grouped.get("2026-06-15")![0];
			const tailEntry = grouped.get("2026-06-16")![0];
			expect(isContinuationEntry(startEntry)).toBe(false);
			expect(isContinuationEntry(tailEntry)).toBe(true);
			// The tail is a distinct clone, not the same reference as the start
			// entry — so flagging one doesn't retroactively flag the other.
			expect(tailEntry).not.toBe(startEntry);
			// It still carries the session's real data (same id, same duration) —
			// `MonthPill`/`SessionListRow` key off `isContinuationEntry`, not a
			// different id, to render it distinctly.
			expect(tailEntry.scheduledStartTime).toBe(startEntry.scheduledStartTime);
			expect(tailEntry.durationMinutes).toBe(startEntry.durationMinutes);
		});

		it("does not add a continuation entry for a same-day plan (regression)", () => {
			const tasks = [task("same-day", "2026-06-15T09:00:00.000Z", 60)];
			const grouped = groupSessionsByDate(tasks, tz);

			expect(grouped.size).toBe(1);
			expect(grouped.get("2026-06-15")?.map((t) => t.id)).toEqual(["same-day"]);
			expect(isContinuationEntry(grouped.get("2026-06-15")![0])).toBe(false);
		});

		it("does not add a continuation entry for a plan ending exactly at midnight", () => {
			// 2026-06-15T22:00Z + 120min = 2026-06-16T00:00Z exactly — no minute
			// actually spills into the next day.
			const tasks = [task("ends-at-midnight", "2026-06-15T22:00:00.000Z", 120)];
			const grouped = groupSessionsByDate(tasks, tz);

			expect(grouped.size).toBe(1);
			expect(grouped.has("2026-06-16")).toBe(false);
		});
	});
});

describe("sessionWindows", () => {
	it("splits a 42 day grid into windows of at most 30 days that cover it", () => {
		const days = getMonthGridDays(new Date(2026, 9, 1)); // Oct 2026, 35 days
		const grid = getMonthGridDays(new Date(2026, 10, 1)); // Nov 2026, 42 days
		for (const list of [days, grid]) {
			const windows = sessionWindows(list[0], list[list.length - 1]);
			const covered = windows.flatMap(([a, b]) =>
				Array.from({ length: (b.getTime() - a.getTime()) / 86_400_000 + 1 }, (_, i) => dateKey(new Date(a.getFullYear(), a.getMonth(), a.getDate() + i))),
			);
			expect(windows.every(([a, b]) => (b.getTime() - a.getTime()) / 86_400_000 < 30)).toBe(true);
			expect(covered).toEqual(list.map(dateKey));
		}
	});
});
