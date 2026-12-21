import { describe, expect, it } from "vitest";
import { fallbackText } from "./fallback-toast";

const start = new Date(2026, 9, 15, 14, 0); // Thu

describe("fallbackText", () => {
	it("says nothing when no task fell back", () => {
		expect(fallbackText([{ start }])).toBeNull();
	});
	it("names the clock hours of one outside task", () => {
		expect(fallbackText([{ outside: true, clocks: [{ from: "18:00", to: "20:00" }], start }])).toEqual({
			title: "Placed outside 18:00–20:00",
			description: "Keep Thu 14:00?",
		});
	});
	it("names the part of the day for windows", () => {
		expect(fallbackText([{ outside: true, windows: ["NIGHT"] as never, start }])?.title).toBe("Placed outside the evening");
	});
	it("names the not-before day of one early task, and hours win when both", () => {
		const early = { early: true, notBefore: new Date(2026, 9, 16, 9).toISOString(), start };
		expect(fallbackText([early])?.title).toBe("Placed before Fri 16/10");
		expect(fallbackText([{ ...early, outside: true, clocks: [{ from: "18:00", to: "20:00" }] }])?.title).toBe("Placed outside 18:00–20:00");
	});
	it("counts several fallback tasks", () => {
		expect(fallbackText([{ outside: true, start }, { early: true, start }, { start }])).toEqual({
			title: "2 tasks at other times",
			description: "Check the times?",
		});
	});
});
