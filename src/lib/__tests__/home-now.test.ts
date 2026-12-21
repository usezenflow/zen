import { zonedDate } from "@/core";
import type { Session } from "@/shared";
import { describe, expect, it } from "vitest";
import { nowState, upNextId } from "../home/now";

const TZ = "UTC";
const day = "2026-11-03";
const iso = (hm: string) => `${day}T${hm}:00Z`;
/** `now` is a wall clock, as `zonedNow` gives it. */
const at = (hm: string) => zonedDate(iso(hm), TZ);
const mk = (id: string, hm: string, mins: number, extra: Partial<Session> = {}) =>
	({ id, title: id, type: "TASK", durationMinutes: mins, scheduledStartTime: iso(hm), ...extra }) as unknown as Session;

describe("nowState", () => {
	it("is empty without work", () => expect(nowState([], at("09:00"), TZ).kind).toBe("empty"));

	it.each([
		["starts 19 minutes away", "09:00", "08:41", "next"],
		["starts exactly an hour away", "09:00", "08:00", "next"],
		["starts 61 minutes away", "09:00", "07:59", "free"],
		["starts 139 minutes away", "13:00", "10:41", "free"],
	])("a task that %s is %s", (_, start, now, kind) => {
		expect(nowState([mk("a", start, 60)], at(now), TZ).kind).toBe(kind);
	});

	it("runs a block as soon as its slot begins", () => {
		expect(nowState([mk("a", "19:00", 60)], at("19:02"), TZ)).toMatchObject({ kind: "run", minsLeft: 58 });
	});

	it("runs the block that holds now, counting down to its end", () => {
		expect(nowState([mk("a", "09:00", 60)], at("09:40"), TZ)).toMatchObject({ kind: "run", minsLeft: 20, progress: 40 / 60 });
	});

	it("runs the latest start when blocks overlap", () => {
		const list = [mk("a", "09:00", 120), mk("b", "09:30", 30)];
		expect(nowState(list, at("09:45"), TZ)).toMatchObject({ kind: "run", session: { id: "b" } });
	});

	it("is done once every block has ended", () => {
		const list = [mk("a", "07:00", 30), mk("b", "08:00", 30)];
		expect(nowState(list, at("20:00"), TZ)).toMatchObject({ kind: "done", total: 2 });
	});
});

describe("upNextId", () => {
	it("is the first unfinished sitting that starts after now", () => {
		const list = [mk("done", "08:00", 30, { completedAt: "x" }), mk("late", "09:00", 30), mk("next", "11:00", 30)];
		expect(upNextId(list, at("08:30"), TZ)).toBe("late");
		expect(upNextId(list, at("09:00"), TZ)).toBe("next");
		expect(upNextId(list, at("12:00"), TZ)).toBeNull();
	});
});
