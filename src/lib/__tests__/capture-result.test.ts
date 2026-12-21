import type { CreateSessionInput } from "@/shared";
import { describe, expect, it } from "vitest";
import type { BulkCreateItemResult } from "@/api/bulk";
import { placedOf } from "@/lib/capture/result";

const task = { type: "TASK", title: "Read", durationMinutes: 60, deadline: "2026-11-09T12:00:00.000Z" } as unknown as CreateSessionInput;
const exam = {
	type: "EXAM",
	title: "Calculus",
	durationMinutes: 120,
	scheduledStartTime: "2026-11-06T02:00:00.000Z",
} as unknown as CreateSessionInput;

describe("placedOf", () => {
	it("marks a task placed where it was asked as not moved", () => {
		const r: BulkCreateItemResult[] = [{ index: 0, status: "CREATED", id: "s1", scheduledStartTime: "2026-11-06T01:00:00.000Z" }];
		expect(placedOf([task], r)[0]).toMatchObject({ id: "s1", moved: false, title: "Read", minutes: 60 });
	});

	it("marks a fixed item moved when its start changed", () => {
		const r: BulkCreateItemResult[] = [{ index: 0, status: "CREATED", id: "s2", scheduledStartTime: "2026-11-06T03:00:00.000Z" }];
		expect(placedOf([exam], r)[0].moved).toBe(true);
	});

	it("gives a failed item no id", () => {
		const r: BulkCreateItemResult[] = [{ index: 0, status: "ERROR", code: "X", message: "no" } as unknown as BulkCreateItemResult];
		expect(placedOf([task], r)[0]).toMatchObject({ id: null, start: null, moved: false });
	});
});
