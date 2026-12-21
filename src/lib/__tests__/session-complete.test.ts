import { describe, expect, it } from "vitest";
import { isClosed, isCompletable } from "../session-complete";

// Ho Chi Minh is UTC+7: a 14:00 start is 07:00Z.
const TZ = "Asia/Ho_Chi_Minh";
const block = { scheduledStartTime: "2026-12-14T07:00:00.000Z", durationMinutes: 90 };
const at = (iso: string) => new Date(iso);

describe("isCompletable", () => {
	it("is open before the start", () => {
		expect(isCompletable(block, at("2026-12-10T07:00:00.000Z"), TZ)).toBe(true);
		expect(isCompletable(block, at("2026-12-14T07:26:59.000Z"), TZ)).toBe(true);
	});

	it("stays open through the end day and the day after it", () => {
		expect(isCompletable(block, at("2026-12-14T16:00:00.000Z"), TZ)).toBe(true); // 23:00 on the end day
		expect(isCompletable(block, at("2026-12-15T16:59:00.000Z"), TZ)).toBe(true); // 23:59 the next day
	});

	it("closes two calendar days after the end", () => {
		expect(isCompletable(block, at("2026-12-15T17:01:00.000Z"), TZ)).toBe(false); // 00:01 on the day after next
	});

	it("is closed without a scheduled start", () => {
		expect(isCompletable({ scheduledStartTime: null, durationMinutes: 60 }, at("2026-12-14T09:00:00.000Z"), TZ)).toBe(false);
	});
});

describe("isClosed", () => {
	const late = at("2026-12-20T07:00:00.000Z");
	it("locks an undone task past its window and never a done one", () => {
		expect(isClosed({ ...block, completedAt: null }, late, TZ)).toBe(true);
		expect(isClosed({ ...block, completedAt: "2026-12-14T09:00:00.000Z" }, late, TZ)).toBe(false);
	});

	it("counts a task that runs past midnight from its end day", () => {
		const overnight = { scheduledStartTime: "2026-12-14T16:00:00.000Z", durationMinutes: 120, completedAt: null }; // 23:00 to 01:00
		expect(isClosed(overnight, at("2026-12-16T16:59:00.000Z"), TZ)).toBe(false);
		expect(isClosed(overnight, at("2026-12-16T17:01:00.000Z"), TZ)).toBe(true);
	});
});
