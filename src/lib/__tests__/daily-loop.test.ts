import type { Session } from "@/shared";
import { describe, expect, it } from "vitest";
import { planDailyLoop } from "../daily-loop-core";

const s = (h: number, m: number) =>
	({ title: "Giải tích 1", type: "TASK", durationMinutes: 60, scheduledStartTime: new Date(2026, 10, 3, h, m).toISOString() }) as Session;
const now = new Date(2026, 10, 3, 5, 0);
const hm = (d: Date) => `${d.getHours()}:${d.getMinutes()}`;

describe("planDailyLoop", () => {
	// The brief is 30 minutes before the first start, held between 06:30 and 09:00.
	it.each([
		["06:00", "6:30"], // below the floor
		["07:00", "6:30"], // brief lands on the floor
		["07:30", "7:0"],
		["09:00", "8:30"],
		["09:30", "9:0"], // brief lands on the cap
		["14:00", "9:0"], // above the cap
	])("first start %s -> brief at %s", (start, want) => {
		const [h, m] = start.split(":").map(Number);
		expect(hm(planDailyLoop([s(h, m)], now)[0].at)).toBe(want);
	});
	it("plans one brief, no check in", () => {
		expect(planDailyLoop([s(9, 0), s(21, 0)], now)).toHaveLength(1);
	});
	it("plans nothing for an empty day or a first start already past", () => {
		expect(planDailyLoop([], now)).toEqual([]);
		expect(planDailyLoop([s(14, 0)], new Date(2026, 10, 3, 12, 0))).toEqual([]);
	});
});
