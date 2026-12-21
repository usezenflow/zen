import { expect, it } from "vitest";
import { clampDay, pageIndex, pageSpan, sameWeekday } from "./week";

it("counts calendar weeks across a DST change", () => {
	const { base, count } = pageSpan("week", new Date(2026, 9, 28), new Date(2026, 9, 1), new Date(2026, 10, 30));
	expect(base).toEqual(new Date(2026, 8, 28));
	expect(count).toBe(10);
	expect(pageIndex("week", base, count, new Date(2026, 10, 2))).toBe(5);
	expect(pageIndex("week", base, count, new Date(2030, 0, 1))).toBe(9);
});

it("spans months from the first of the month", () => {
	const { base, count } = pageSpan("month", new Date(2026, 11, 19), new Date(2026, 9, 15), new Date(2027, 0, 3));
	expect(base).toEqual(new Date(2026, 9, 1));
	expect(count).toBe(4);
	expect(pageIndex("month", base, count, new Date(2026, 11, 31))).toBe(2);
});

it("keeps the weekday and the bounds", () => {
	expect(sameWeekday(new Date(2026, 9, 29), new Date(2026, 10, 2))).toEqual(new Date(2026, 10, 5));
	expect(clampDay(new Date(2026, 11, 5), new Date(2026, 9, 1), new Date(2026, 10, 30))).toEqual(new Date(2026, 10, 30));
});
