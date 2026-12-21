import { describe, expect, it } from "vitest";
import { resolveItemStart } from "@/lib/extract/placement";

const tz = "Asia/Ho_Chi_Minh";
const now = new Date("2026-11-09T08:00:00+07:00");

describe("resolveItemStart", () => {
	it("starts a deadline-only item on the half hour, before its deadline", () => {
		const start = resolveItemStart({ deadline: "2026-11-09T16:50:00+07:00", durationMinutes: 60 }, undefined, tz, now);
		expect([start.getHours(), start.getMinutes()]).toEqual([15, 30]);
	});
	it.each([
		["16:14", 16, 0],
		["16:15", 16, 30],
		["16:44", 16, 30],
		["16:45", 17, 0],
	])("rounds a typed start %s to the half hour", (clock, h, m) => {
		const start = resolveItemStart({ startsAt: `2026-11-09T${clock}:00+07:00` }, undefined, tz, now);
		expect([start.getHours(), start.getMinutes()]).toEqual([h, m]);
	});
});
