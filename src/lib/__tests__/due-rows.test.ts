import type { Session } from "@/shared";
import { describe, expect, it } from "vitest";
import { dueRows, dueSitting, isDueRow, withDueRows } from "../home/due-rows";

const mk = (id: string, extra: Partial<Session> = {}) =>
	({
		id,
		title: id,
		type: "ASSIGNMENT",
		durationMinutes: 60,
		scheduledStartTime: "2026-11-03T02:00:00Z",
		deadline: "2026-11-05T16:59:30Z",
		planGroupId: "g",
		completedAt: null,
		...extra,
	}) as Session;

describe("dueRows", () => {
	it("gives one row per plan group at the exact deadline, titled by the last sitting", () => {
		const rows = dueRows([mk("a"), mk("b", { scheduledStartTime: "2026-11-04T02:00:00Z" }), mk("c", { planGroupId: null, deadline: "2026-11-06T10:00:00Z" })]);
		expect(rows.map((r) => [r.id, r.title, r.scheduledStartTime, r.durationMinutes])).toEqual([
			["due:g", "b", "2026-11-05T16:59:30Z", 0],
			["due:c", "c", "2026-11-06T10:00:00Z", 0],
		]);
		expect(rows.every(isDueRow)).toBe(true);
	});
	it("is done only when every sitting is", () => {
		const done = "2026-11-03T05:00:00Z";
		expect(dueRows([mk("a", { completedAt: done }), mk("b")])[0].completedAt).toBeNull();
		expect(dueRows([mk("a", { completedAt: done }), mk("b", { completedAt: done })])[0].completedAt).toBe(done);
	});
	it("skips a plain task and an assignment without a deadline", () => {
		expect(dueRows([mk("t", { type: "TASK" }), mk("n", { deadline: null })])).toEqual([]);
	});
	it("opens the first unfinished sitting, else the last", () => {
		const done = "2026-11-03T05:00:00Z";
		const [a, b, c] = [
			mk("a", { completedAt: done }),
			mk("b", { scheduledStartTime: "2026-11-04T02:00:00Z" }),
			mk("c", { scheduledStartTime: "2026-11-05T02:00:00Z" }),
		];
		const [due] = dueRows([a, b, c]);
		expect(dueSitting(due, [c, b, a])?.id).toBe("b");
		const all = [c, b, a].map((s) => ({ ...s, completedAt: done }));
		expect(dueSitting(due, all)?.id).toBe("c");
	});
	it("merges in start order", () => {
		const [due] = dueRows([mk("a")]);
		const early = mk("x", { scheduledStartTime: "2026-11-05T01:00:00Z" });
		const late = mk("y", { scheduledStartTime: "2026-11-05T20:00:00Z" });
		expect(withDueRows([late, early], [due]).map((s) => s.id)).toEqual(["x", "due:g", "y"]);
	});
});
