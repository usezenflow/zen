import { expect, it } from "vitest";
import { clampDay, sameWeekday, UNIT } from "./week";

it("keeps the weekday and the bounds", () => {
	expect(sameWeekday(new Date(2026, 9, 29), new Date(2026, 10, 2))).toEqual(new Date(2026, 10, 5));
	expect(clampDay(new Date(2026, 11, 5), new Date(2026, 9, 1), new Date(2026, 10, 30))).toEqual(new Date(2026, 10, 30));
});

it("steps one day under the month grid, across the month's end too", () => {
	expect(UNIT.monthDay.add(new Date(2026, 0, 15), 1)).toEqual(new Date(2026, 0, 16));
	expect(UNIT.monthDay.add(new Date(2026, 0, 31), 1)).toEqual(new Date(2026, 1, 1));
});
