import type { EditFields } from "@/shared";
import { describe, expect, it } from "vitest";
import { makeSession } from "@/test/fixtures";
import { deleteScopes, saidOf } from "../home/edit-diff";
import { editPatch, undoPatch } from "../home/edit-fields";

const TZ = "Asia/Ho_Chi_Minh";
// Wed 16/12/2026 21:00 local, 60 minutes, due Sun 20/12 23:59.
const task = makeSession({ type: "TASK", scheduledStartTime: "2026-12-16T14:00:00.000Z", durationMinutes: 60, deadline: "2026-12-20T16:59:00.000Z" });
const patch = (f: EditFields, s = task) => editPatch(f, s, TZ);

describe("editPatch", () => {
	it("adds exactly 15 minutes", () => expect(patch({ by: 15 }).durationMinutes).toBe(75));
	it("shifts the start by minutes", () => expect(patch({ shift: { minutes: 60 } })).toEqual({ scheduledStartTime: "2026-12-16T15:00:00.000Z" }));
	it("keeps a shift of 15 minutes exact", () => expect(patch({ shift: { minutes: 15 } })).toEqual({ scheduledStartTime: "2026-12-16T14:15:00.000Z" }));
	it("keeps a typed clock exact", () => expect(patch({ time: 21 * 60 + 21 })).toEqual({ scheduledStartTime: "2026-12-16T14:21:00.000Z" }));
	it("shifts the start by days at the same clock", () => expect(patch({ shift: { days: 1 } })).toEqual({ scheduledStartTime: "2026-12-17T14:00:00.000Z" }));
	it("shifts from the named day", () =>
		expect(patch({ range: { from: "2026-12-18" }, shift: { minutes: 30 } })).toEqual({ scheduledStartTime: "2026-12-18T14:30:00.000Z" }));
	it("puts a clock on the named day", () =>
		expect(patch({ time: 540, range: { from: "2026-12-18" } })).toEqual({ scheduledStartTime: "2026-12-18T02:00:00.000Z" }));
	it("puts a clock on the same day when no day is named", () => expect(patch({ time: 540 })).toEqual({ scheduledStartTime: "2026-12-16T02:00:00.000Z" }));
	// 21:00 to 22:00. The start goes along, or the server may place a longer row elsewhere.
	it.each<[string, EditFields, string, number]>([
		["keeps the start for a later end", { end: 23 * 60 }, "2026-12-16T14:00:00.000Z", 120],
		["keeps the start for an earlier end after it", { end: 21 * 60 + 30 }, "2026-12-16T14:00:00.000Z", 30],
		["moves the start when the end is before it", { end: 20 * 60 }, "2026-12-16T12:00:00.000Z", 60],
		["moves the start when the end is on it", { end: 21 * 60 }, "2026-12-16T13:00:00.000Z", 60],
		["reads 9:30 after a 21:00 start as 21:30", { end: 570, endHalf: true }, "2026-12-16T14:00:00.000Z", 30],
		["reads 8:30 before a 21:00 start as 20:30", { end: 510, endHalf: true }, "2026-12-16T12:30:00.000Z", 60],
		["ends past midnight", { end: 30 }, "2026-12-16T14:00:00.000Z", 210],
		["ends at midnight", { end: 1440 }, "2026-12-16T14:00:00.000Z", 180],
		["counts from a start said with it", { time: 20 * 60, end: 21 * 60 }, "2026-12-16T13:00:00.000Z", 60],
		["keeps a length said with it", { len: 90, end: 23 * 60 }, "2026-12-16T14:30:00.000Z", 90],
		["keeps the clock on another day", { range: { from: "2026-12-18" }, end: 23 * 60 }, "2026-12-18T14:00:00.000Z", 120],
	])("an end %s", (_, f, scheduledStartTime, durationMinutes) => expect({ durationMinutes: 60, ...patch(f) }).toEqual({ scheduledStartTime, durationMinutes }));
	it("leaves a range on a row with a deadline to the server as days", () =>
		expect(patch({ range: { from: "2026-12-17", to: "2026-12-19" }, windows: ["NIGHT"], after: 1080, before: 1260 })).toEqual({
			days: ["2026-12-17", "2026-12-18", "2026-12-19"],
			windows: ["NIGHT"],
			clocks: [{ from: "18:00", to: "21:00" }],
		}));
	it("starts a row with no deadline on the first day at its clock", () =>
		expect(patch({ range: { from: "2026-12-17", to: "2026-12-19" } }, { ...task, deadline: null })).toEqual({
			scheduledStartTime: "2026-12-17T14:00:00.000Z",
		}));
	it("sends at most 60 days, and one for a range said backwards", () => {
		expect(patch({ range: { from: "2026-12-17", to: "2027-06-01" } }).days).toHaveLength(60);
		expect(patch({ range: { from: "2026-12-17", to: "2026-12-10" } }).days).toEqual(["2026-12-17"]);
	});
	it("takes a shift back past midnight to the day before", () =>
		expect(patch({ shift: { minutes: -60 } }, { ...task, scheduledStartTime: "2026-12-16T17:30:00.000Z" })).toEqual({ scheduledStartTime: "2026-12-16T16:30:00.000Z" }));
	// 21:00 on Wed 16/12, no deadline: the words give a start.
	it.each<[string, EditFields, string]>([
		["a part of the day it is not in", { windows: ["MORNING"] }, "2026-12-16T02:00:00.000Z"],
		["a part of the day it is in", { windows: ["NIGHT"] }, "2026-12-16T14:00:00.000Z"],
		["a bound after it", { after: 1320 }, "2026-12-16T15:00:00.000Z"],
		["a bound before it", { before: 1200 }, "2026-12-16T12:00:00.000Z"],
		["a week it is already in", { range: { from: "2026-12-14", to: "2026-12-20" } }, "2026-12-16T14:00:00.000Z"],
		["a day and a part of it", { range: { from: "2026-12-18" }, windows: ["MORNING"] }, "2026-12-18T02:00:00.000Z"],
	])("an event takes %s", (_, f, scheduledStartTime) => expect(patch(f, { ...task, deadline: null })).toEqual({ scheduledStartTime }));
	it("clears the deadline", () => expect(patch({ deadline: "" })).toEqual({ deadline: null }));
	it("sets the length", () => expect(patch({ len: 90 })).toEqual({ durationMinutes: 90 }));
	it("rounds a length to 5 minutes", () => {
		expect(patch({ by: 45 })).toEqual({ durationMinutes: 105 });
		expect(patch({ len: 40 })).toEqual({ durationMinutes: 40 });
		expect(patch({ by: 7 })).toEqual({ durationMinutes: 65 });
	});
	it("never goes under 5 minutes", () => expect(patch({ by: -90 })).toEqual({ durationMinutes: 5 }));
	it("sets the deadline in the user's zone", () => expect(patch({ deadline: "2026-12-19 18:00" })).toEqual({ deadline: "2026-12-19T11:00:00.000Z" }));
	it("extends the deadline by days", () => expect(patch({ deadlineDays: 2 })).toEqual({ deadline: "2026-12-22T16:59:00.000Z" }));
	it("lets a synced row take a length, deadline and move", () =>
		expect(patch({ len: 90, deadline: "2026-12-19 18:00", shift: { days: 1 } }, { ...task, source: "LMS", type: "ASSIGNMENT" })).toEqual({
			durationMinutes: 90,
			deadline: "2026-12-19T11:00:00.000Z",
			scheduledStartTime: "2026-12-17T14:00:00.000Z",
		}));
	it("sets a note, and clears it with an empty one", () => {
		expect(patch({ note: "x" })).toEqual({ note: "x" });
		expect(patch({ note: "" })).toEqual({ note: null });
	});
	it("renames a portal lecture", () => expect(patch({ title: "Deploy v2" }, { ...task, source: "PORTAL", type: "LECTURE" })).toEqual({ title: "Deploy v2" }));
	it("sets a place, and clears it with an empty one", () => {
		expect(patch({ location: "A2" })).toEqual({ location: "A2" });
		expect(patch({ location: "" })).toEqual({ location: null });
	});
	it("sends reminders as minutes before start", () => expect(patch({ reminders: [15] })).toEqual({ reminderMinutes: [15] }));
	it("is empty when the fields change nothing it can carry", () => expect(patch({ anchor: "afterExam", latest: true })).toEqual({}));
});

describe("undoPatch", () => {
	it("holds the old value of every field the patch sets, an explicit start included", () =>
		expect(undoPatch(task, { scheduledStartTime: "2026-12-17T14:00:00.000Z", days: ["2026-12-17"], durationMinutes: 90 })).toEqual({
			scheduledStartTime: task.scheduledStartTime,
			days: [],
			durationMinutes: 60,
		}));
});

describe("deleteScopes", () => {
	const rows = [
		{ id: "a", start: 100, end: 160, done: true },
		{ id: "b", start: 200, end: 260, done: false },
		{ id: "c", start: 300, end: 360, done: false },
		{ id: "d", start: 400, end: 460, done: true },
	];
	it("asks nothing for a one-off", () => expect(deleteScopes([rows[1]], "b", 0)).toEqual([{ key: "one", ids: ["b"] }]));
	it("offers this one and the upcoming ones, never a done one", () =>
		expect(deleteScopes(rows, "b", 150)).toEqual([
			{ key: "one", ids: ["b"] },
			{ key: "later", ids: ["b", "c"] },
		]));
	it("asks nothing from the last upcoming sitting", () => expect(deleteScopes(rows, "c", 150)).toEqual([{ key: "one", ids: ["c"] }]));
});

describe("saidOf", () => {
	const said = (after: Partial<typeof task>) => saidOf(task, { ...task, ...after }, TZ);
	it("says a rename", () => expect(said({ title: "Deploy v2" })).toEqual(["Rename to Deploy v2"]));
	it("says a note set and a note removed", () => {
		expect(said({ note: "<p>x</p>" })).toEqual(["Note updated"]);
		expect(saidOf({ ...task, note: "<p>x</p>" }, task, TZ)).toEqual(["Note removed"]);
	});
	it("says a place and its removal", () => {
		expect(said({ location: "A2" })).toEqual(["Place A2"]);
		expect(saidOf({ ...task, location: "A2" }, { ...task, location: null }, TZ)).toEqual(["Place removed"]);
	});
	it("says reminders", () => expect(said({ reminderMinutes: [15, 60] })).toEqual(["Remind 15 min, 1 hr before"]));
});
