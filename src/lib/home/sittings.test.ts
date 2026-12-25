import { describe, expect, it } from "vitest";
import type { CreateSessionInput, SittingsEdit } from "@/shared";
import { allPlaced, dropped, type Like, newSittings, type Sitting } from "./sittings";

const TZ = "Asia/Ho_Chi_Minh";
const task: Like = { type: "TASK", title: "Ôn", note: null, location: null, reminderMinutes: [], durationMinutes: 60, deadline: "2026-12-30T16:59:00.000Z" };
const run: Like = { ...task, type: "DND", deadline: null };
const at = (id: string, d: number, h: number, len = 60): Sitting => ({ id, start: new Date(2026, 11, d, h), end: new Date(2026, 11, d, h, len) });
const TONIGHT: SittingsEdit = { windows: ["NIGHT"], range: { from: "2026-12-23" } };
type Probe = CreateSessionInput & { days?: string[]; deadline?: string; sittings?: { start: string }[] };
const ask = (e: SittingsEdit, { like = task, group = [] as Sitting[], h = 10, mi = 0 } = {}) => newSittings(e, like, group, new Date(2026, 11, 23, h, mi), TZ) as Probe[] | null;
const starts = (list: Probe[] | null) => list?.map((p) => p.sittings?.[0].start);

describe("newSittings", () => {
	it("takes tonight while an hour of it is left, and never a tonight that is over", () => {
		expect(ask(TONIGHT, { h: 21 })).toHaveLength(1);
		expect(ask(TONIGHT, { h: 21, mi: 30 })).toBeNull();
		expect(ask(TONIGHT, { h: 23, mi: 40 })).toBeNull();
	});
	it("with only a part of the day said, begins tomorrow once today's is over", () => {
		expect(ask({ n: 1, windows: ["NIGHT"] }, { h: 23 })![0].days![0]).toBe("2026-12-24");
	});
	it("puts one on each day left of a daily add", () => {
		const e: SittingsEdit = { n: 1, daily: true, windows: ["NIGHT"], range: { from: "2026-12-23", to: "2026-12-25" } };
		expect(ask(e)!.map((p) => p.days)).toEqual([["2026-12-23"], ["2026-12-24"], ["2026-12-25"]]);
		expect(ask(e, { h: 23 })).toHaveLength(2);
	});
	it("never lands a stated time on a session of the same item", () => {
		const group = [at("a", 23, 20)];
		expect(ask({ n: 1, time: 1200, range: { from: "2026-12-23" } }, { group })).toBeNull();
		expect(starts(ask({ n: 1, time: 1200 }, { group }))).toEqual(["2026-12-24T13:00:00.000Z"]);
	});
	it("keeps a fixed item's own time on a day it is not on", () => {
		expect(starts(ask({ n: 1, range: { from: "2026-12-26" } }, { like: run, group: [at("a", 24, 6)] }))).toEqual(["2026-12-25T23:00:00.000Z"]);
	});
	it("is due when the item is, by the day said when that is later, and by the deadline said", () => {
		expect(ask(TONIGHT)![0].deadline).toBe(task.deadline);
		expect(ask({ n: 1, range: { from: "2027-01-02" } })![0].deadline).toBe("2027-01-02T16:59:00.000Z");
		expect(ask({ n: 1, deadline: "2026-12-25 17:00" })![0].deadline).toBe("2026-12-25T10:00:00.000Z");
	});
	it("looks a week ahead when the item's deadline has passed", () => {
		expect(ask({ n: 1 }, { like: { ...task, deadline: "2026-12-01T00:00:00.000Z" } })![0].days).toHaveLength(7);
	});
	it("refuses more than a plan holds, and a named day that is over", () => {
		expect(ask({ n: 48 })).toHaveLength(48);
		expect(ask({ n: 49 })).toBeNull();
		expect(ask({ days: ["2026-12-23", "2026-12-25"], windows: ["MORNING"] }, { h: 12 })).toBeNull();
	});
});

describe("dropped", () => {
	const open = [at("a", 23, 9), at("b", 23, 20), at("c", 24, 20), at("d", 25, 9)];
	it.each<[string, SittingsEdit, string[]]>([
		["this one, wherever it is", { here: true }, ["b"]],
		["the last ones with no day said", { n: 2 }, ["c", "d"]],
		["the first evenings", { n: 1, windows: ["NIGHT"] }, ["b"]],
		["every evening with no count", { windows: ["NIGHT"] }, ["b", "c"]],
		["the one running at a time", { time: 1230 }, ["b", "c"]],
		["none that match", { range: { from: "2026-12-30" } }, []],
	])("%s", (_, e, want) => expect(dropped({ ...e, drop: true }, open, "b")).toEqual(want));
});

it("a session outside the hours asked, early, refused or split is not placed", () => {
	const slots = [{ start: "2026-12-23T13:00:00.000Z", durationMinutes: 60 }];
	expect(allPlaced([{ slots }])).toBe(true);
	for (const bad of [{ slots, outside: true }, { slots, early: true }, { slots: [], error: "x" }, { slots: [] }, { slots: [...slots, ...slots] }]) expect(allPlaced([{ slots }, bad])).toBe(false);
});
