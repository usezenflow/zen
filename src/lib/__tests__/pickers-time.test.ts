import { describe, expect, it } from "vitest";
import { DAY_END, deadlineCap, earliestMinute, isDayDisabled, stepMinute } from "@/lib/pickers/time";

// Tuesday 3 Nov 2026, 14:07 local.
const NOW = new Date(2026, 10, 3, 14, 7);

describe("date and time", () => {
	it("starts today at the next slot", () => {
		expect(earliestMinute(NOW, NOW)).toBe(14 * 60 + 30);
	});

	it("starts other days at midnight", () => {
		expect(earliestMinute(new Date(2026, 10, 4), NOW)).toBe(0);
	});

	it("dims days before today and today once no time is left", () => {
		expect(isDayDisabled(new Date(2026, 10, 2), NOW)).toBe(true);
		expect(isDayDisabled(NOW, NOW)).toBe(false);
		expect(isDayDisabled(NOW, new Date(2026, 10, 3, 23, 50))).toBe(true);
		expect(isDayDisabled(new Date(2026, 10, 4), new Date(2026, 10, 3, 23, 50))).toBe(false);
	});

	it("steps by 30 minutes and stops at the floor and the day end", () => {
		expect(stepMinute(870, -1, 870)).toBe(870);
		expect(stepMinute(840, 1, 0)).toBe(870);
		expect(stepMinute(DAY_END, 1, 0)).toBe(DAY_END);
	});

	it("snaps a minute to the grid and keeps it above the floor", () => {
		expect(stepMinute(847, 0, 0)).toBe(840);
		expect(stepMinute(600, 0, 855)).toBe(855);
	});
});

describe("deadline cap", () => {
	it("caps a deadline at 30 days from today's start", () => {
		expect(deadlineCap(NOW)).toEqual(new Date(2026, 11, 3));
	});
});
