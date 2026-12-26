// A read task that names a saved event goes to the server linked to it.
import { expect, it } from "vitest";
import { editItem } from "@/lib/capture/edit-item";
import { understoodOfItem } from "@/lib/extract/adapt";
import type { ReaderItem } from "@/shared";

const item: ReaderItem = {
	type: "TASK", title: "Làm slide", durationMinutes: 60, deadline: "2026-11-18 14:00", confidence: 1, inferred: [], flags: [], alternatives: [], evidence: "", checked: true,
	prepFor: { id: "m1", title: "Họp nhóm", type: "DND", startsAt: "2026-11-18T07:00:00.000Z" },
};

it("carries the event as the task's link", () =>
	expect(understoodOfItem(item, "Asia/Ho_Chi_Minh").link).toEqual({ sessionId: "m1", startsAt: new Date("2026-11-18T07:00:00.000Z"), kind: "DND", subject: "Họp nhóm" }));

it("drops the event once the task repeats, which has no deadline", () => {
	const next = editItem(item, { scope: "following", every: { n: 1, unit: "day" }, stop: false, rest: "" }, {}, ["2026-11-18"], new Date(2026, 10, 17, 10));
	expect(next?.rrule).toBeTruthy();
	expect(next?.prepFor).toBeUndefined();
});
