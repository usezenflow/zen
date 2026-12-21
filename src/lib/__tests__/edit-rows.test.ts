import { beforeEach, describe, expect, it } from "vitest";
import { moveTimes, placeIso, rowsOf } from "../home/edit-rows";
import { setLanguage } from "../i18n";

beforeEach(() => setLanguage("vi"));
const tz = "Asia/Ho_Chi_Minh";
const s = (id: string, start: string, over: object = {}) =>
	({
		id,
		title: id,
		type: "TASK",
		durationMinutes: 60,
		scheduledStartTime: new Date(`${start}+07:00`).toISOString(),
		deadline: null,
		prepForSessionId: null,
		seriesId: null,
		completedAt: null,
		...over,
	}) as never;

describe("edit rows", () => {
	it("takes the exam as the deadline of its prep and drops due dates", () => {
		const rows = rowsOf(
			[
				s("x", "2026-12-14T20:00:00", { type: "EXAM" }),
				s("p", "2026-12-14T19:00:00", { prepForSessionId: "x" }),
				s("a", "2026-12-14T21:00:00", { type: "ASSIGNMENT" }),
			],
			tz,
		);
		expect(rows.map((r) => r.id)).toEqual(["x", "p"]);
		expect(rows[1]).toMatchObject({ date: "2026-12-14", start: 1140, end: 1200, fixed: false, due: { date: "2026-12-14", at: 1200 } });
		expect(rows[0].fixed).toBe(true);
	});
	it("round trips a place and names moves with the day only when it changes", () => {
		expect(placeIso({ date: "2026-12-14", start: 1290 }, tz)).toBe("2026-12-14T14:30:00.000Z");
		const m = { id: "a", title: "A", from: { date: "2026-12-14", start: 1290 }, to: { date: "2026-12-14", start: 1320 } };
		expect(moveTimes(m, "2026-12-14")).toEqual({ from: "21:30", to: "22:00" });
		expect(moveTimes({ ...m, to: { date: "2026-12-16", start: 1200 } }, "2026-12-14")).toEqual({ from: "T2 21:30", to: "T4 20:00" });
	});
});
