import { describe, expect, it } from "vitest";
import { type SpanCandidate, sessionSpan, spanDay } from "../session-spans";

const TZ = "Asia/Ho_Chi_Minh";
const day = (d: number) => new Date(2026, 10, d);
const holiday = (id: string, start: string, durationMinutes = 1440): SpanCandidate => ({
	id,
	type: "HOLIDAY",
	scheduledStartTime: start,
	durationMinutes,
});
const block = (id: string, start: string, durationMinutes: number): SpanCandidate => ({
	id,
	type: "TASK",
	scheduledStartTime: start,
	durationMinutes,
});

describe("sessionSpan", () => {
	it("draws a one-day holiday as a span of that day", () => {
		const span = sessionSpan(holiday("h", "2026-11-11T00:00:00+07:00"), TZ);
		expect(span && spanDay(span, day(11))).toEqual({ n: 1, total: 1 });
	});

	it("counts a camping trip by the days its last minute reaches", () => {
		// 08:00 on Tue 3 Nov until 08:00 on Fri 6 Nov: the last minute is Fri.
		const span = sessionSpan(block("c", "2026-11-03T08:00:00+07:00", 3 * 1440), TZ);
		expect(span && spanDay(span, day(4))).toEqual({ n: 2, total: 4 });
	});

	it("keeps a block that ends before midnight to its start day", () => {
		expect(sessionSpan(block("t", "2026-11-03T00:00:00+07:00", 1440 - 15), TZ)).toBeNull();
	});

	it("keeps a late night block that crosses midnight on its dot", () => {
		expect(sessionSpan(block("n", "2026-11-03T22:00:00+07:00", 180), TZ)).toBeNull();
	});
});
