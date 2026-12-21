import type { Session } from "@/shared";
import { describe, expect, it } from "vitest";
import { planCheckIn, planReminders } from "../daily-loop-core";

const row = (id: string, h: number, m: number, over: Partial<Session> = {}) =>
	({
		id,
		title: `Task ${id}`,
		type: "TASK",
		durationMinutes: 60,
		scheduledStartTime: new Date(2026, 10, 3, h, m).toISOString(),
		reminderMinutes: [],
		completedAt: null,
		...over,
	}) as unknown as Session;
const now = new Date(2026, 10, 3, 8, 0);
const hm = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;

describe("planReminders", () => {
	it("uses the default minutes when the session has none", () => {
		const [r] = planReminders([row("a", 10, 0)], now, 15);
		expect([r.sessionId, r.title, hm(r.at), r.time]).toEqual(["a", "Task a", "9:45", "10:00"]);
	});

	it("uses the session's own minutes over the default, and 0 is no alarm", () => {
		expect(planReminders([row("a", 10, 0, { reminderMinutes: [30] })], now, 15).map((r) => hm(r.at))).toEqual(["9:30"]);
		expect(planReminders([row("a", 10, 0, { reminderMinutes: [0] })], now, 15)).toEqual([]);
		expect(planReminders([row("a", 10, 0)], now, 0)).toEqual([]);
	});

	it("skips protected blocks, completed sessions and alarms already past", () => {
		const sessions = [
			row("dnd", 10, 0, { type: "DND" }),
			row("hol", 10, 0, { type: "HOLIDAY" }),
			row("done", 10, 0, { completedAt: "2026-11-03T02:00:00.000Z" }),
			row("late", 8, 10),
		];
		expect(planReminders(sessions, now, 15)).toEqual([]);
	});

	it("plans the soonest 40", () => {
		const plans = planReminders(
			Array.from({ length: 45 }, (_, i) => row(`s${i}`, 9 + Math.floor(i / 4), (i % 4) * 15)),
			now,
			15,
		);
		expect(plans).toHaveLength(40);
		expect(plans.map((p) => p.at.getTime())).toEqual([...plans.map((p) => p.at.getTime())].sort((a, b) => a - b));
	});
});

describe("planCheckIn", () => {
	it("waits for 21:00 when the work ends earlier", () => {
		const plan = planCheckIn([row("a", 14, 0)], now);
		expect(plan && [hm(plan.at), plan.n]).toEqual(["21:00", 1]);
	});

	it("waits for the last end when it is after 21:00", () => {
		const plan = planCheckIn([row("a", 20, 0, { durationMinutes: 150 })], now);
		expect(plan && hm(plan.at)).toBe("22:30");
	});

	it("counts only unchecked flexible work today", () => {
		const sessions = [
			row("a", 14, 0),
			row("b", 15, 0, { completedAt: "2026-11-03T08:00:00.000Z" }),
			row("exam", 16, 0, { type: "EXAM" }),
			row("other", 14, 0, { scheduledStartTime: new Date(2026, 10, 4, 14, 0).toISOString() }),
		];
		expect(planCheckIn(sessions, now)?.n).toBe(1);
		expect(planCheckIn([row("exam", 16, 0, { type: "EXAM" })], now)).toBeNull();
	});

	it("plans nothing when the check-in time has passed", () => {
		expect(planCheckIn([row("a", 14, 0)], new Date(2026, 10, 3, 21, 30))).toBeNull();
	});
});
