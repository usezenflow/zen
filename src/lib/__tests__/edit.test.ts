import { beforeEach, describe, expect, it } from "vitest";
import { clock, conflictOf, gapOn, minsText } from "../home/edit";
import { setLanguage } from "../i18n";

beforeEach(() => setLanguage("vi"));

describe("clock", () => {
	it("wraps past midnight", () => {
		expect(clock(1440)).toBe("24:00");
		expect(clock(1500)).toBe("01:00");
	});
});

describe("gapOn", () => {
	const busy = [{ start: 600, end: 660 }];
	it("takes the start when free", () => expect(gapOn(busy, 540, 60)).toBe(540));
	it("takes the next free start", () => expect(gapOn(busy, 600, 60)).toBe(660));
	it("falls back to the nearest before", () => expect(gapOn([{ start: 600, end: 1440 }], 700, 60)).toBe(540));
	it("is null when the day is full", () => expect(gapOn([{ start: 360, end: 1440 }], 600, 60)).toBeNull());
	it("keeps clear of the floor", () => expect(gapOn([], 360, 60, 480)).toBe(480));
});

describe("minsText", () => {
	it("reads minutes and hours", () => {
		expect(minsText(90)).toBe("90 phút");
		expect(minsText(120)).toBe("2 giờ");
		expect(minsText(150)).toBe("2 giờ 30 phút");
	});
});

describe("conflictOf with an appointment", () => {
	const at = { date: "2026-12-21", done: false, series: false };
	const meeting = { ...at, id: "m", title: "meeting", start: 840, end: 900, fixed: true, due: null };
	const plan = { ...at, id: "p", title: "deploy app", start: 840, end: 960, fixed: false, due: { date: "2026-12-27", at: 1440 } };
	const ctx = { today: "2026-12-20", now: 660 };
	const movedBy = (self: typeof meeting | typeof plan) => conflictOf(self, () => [meeting, plan], ctx)?.choices[0].moves.map((m) => m.id);

	it("moves the plan, whichever of the two was just added", () => {
		expect(movedBy(meeting)).toEqual(["p"]);
		expect(movedBy(plan)).toEqual(["p"]);
	});
});
