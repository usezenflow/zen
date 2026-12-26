import type { Session } from "@/shared";
import { describe, expect, it } from "vitest";
import { reviewDeviceEvents } from "../device-calendar/moves";
import type { DeviceLinks } from "../device-calendar/plan";

const START = Date.parse("2026-11-02T02:00:00.000Z");
const HOUR = 60 * 60_000;

function task(over: Partial<Session> = {}): Session {
	return {
		id: "s1",
		type: "TASK",
		scheduledStartTime: new Date(START).toISOString(),
		durationMinutes: 60,
		reminderMinutes: [],
		...over,
	} as Session;
}

const links: DeviceLinks = {
	s1: { eventId: "e1", hash: "h", startMs: START, endMs: START + HOUR },
};
const sessions = (s: Session) => new Map([[s.id, s]]);

describe("reviewDeviceEvents", () => {
	it("turns a phone move of a task into a move", () => {
		const moved = START + 2 * HOUR;
		const review = reviewDeviceEvents(links, { e1: { startMs: moved, endMs: moved + HOUR } }, sessions(task()));
		expect(review.moves).toEqual([{ key: "s1", startMs: moved, durationMinutes: 60 }]);
		expect(review.restore.size).toBe(0);
	});

	it("snaps a flexible session's phone time to the 30-minute grid and keeps at least 30 minutes", () => {
		const review = reviewDeviceEvents(links, { e1: { startMs: START + 7 * 60_000, endMs: START + 10 * 60_000 } }, sessions(task()));
		expect(review.moves).toEqual([{ key: "s1", startMs: START, durationMinutes: 30 }]);
	});

	it("rewrites an event the phone deleted", () => {
		const review = reviewDeviceEvents(links, { e1: null }, sessions(task()));
		expect(review.moves).toEqual([]);
		expect([...review.restore]).toEqual(["s1"]);
		expect(review.removed).toEqual([]);
	});

	it("removes a busy block the phone deleted, unless Zenflow moved it after the last write", () => {
		const removed = reviewDeviceEvents(links, { e1: null }, sessions(task({ type: "DND" })));
		expect(removed.removed).toEqual(["s1"]);
		expect(removed.restore.size).toBe(0);
		const moved = task({ type: "DND", scheduledStartTime: new Date(START + HOUR).toISOString() });
		const kept = reviewDeviceEvents(links, { e1: null }, sessions(moved));
		expect(kept.removed).toEqual([]);
		expect([...kept.restore]).toEqual(["s1"]);
	});

	it("leaves events it could not read alone", () => {
		const review = reviewDeviceEvents(links, {}, sessions(task()));
		expect(review.moves).toEqual([]);
		expect(review.restore.size).toBe(0);
	});

	it("does not move a session Zenflow changed after the last write", () => {
		const moved = START + 2 * HOUR;
		const changed = task({ scheduledStartTime: new Date(START + HOUR).toISOString() });
		const review = reviewDeviceEvents(links, { e1: { startMs: moved, endMs: moved + HOUR } }, sessions(changed));
		expect(review.moves).toEqual([]);
		expect([...review.restore]).toEqual(["s1"]);
	});

	it("moves an assignment, with or without a deadline, since every assignment is flexible", () => {
		const moved = START + 2 * HOUR;
		const times = { e1: { startMs: moved, endMs: moved + HOUR } };
		const lms = task({ type: "ASSIGNMENT", source: "LMS", deadline: new Date(START + 9 * HOUR).toISOString() });
		expect(reviewDeviceEvents(links, times, sessions(lms)).moves).toHaveLength(1);
		expect(reviewDeviceEvents(links, times, sessions(task({ type: "ASSIGNMENT", source: "LMS" }))).moves).toHaveLength(1);
	});

	it("does not move fixed sessions", () => {
		const moved = START + 2 * HOUR;
		const times = { e1: { startMs: moved, endMs: moved + HOUR } };
		expect(reviewDeviceEvents(links, times, sessions(task({ type: "LECTURE" }))).moves).toEqual([]);
	});

	it("restores an edit that changes nothing once rounded", () => {
		const review = reviewDeviceEvents(links, { e1: { startMs: START, endMs: START + HOUR + 60_000 } }, sessions(task()));
		expect(review.moves).toEqual([]);
		expect([...review.restore]).toEqual(["s1"]);
	});
});

describe("reviewDeviceEvents reminders", () => {
	const linkWithAlarm: DeviceLinks = {
		s1: { eventId: "e1", hash: "h", startMs: START, endMs: START + HOUR, alarms: [30] },
	};

	it("keeps phone alarms that fit a session", () => {
		const review = reviewDeviceEvents(linkWithAlarm, { e1: { startMs: START, endMs: START + HOUR, alarms: [1440, 10] } }, new Map([["s1", task()]]));
		expect(review.reminders).toEqual([{ key: "s1", minutes: [1440, 10] }]);
		expect(review.restore.size).toBe(0);
	});

	it("keeps an alarm deleted on the phone as no reminder, not the default one", () => {
		const review = reviewDeviceEvents(linkWithAlarm, { e1: { startMs: START, endMs: START + HOUR, alarms: [] } }, new Map([["s1", task()]]));
		expect(review.reminders).toEqual([{ key: "s1", minutes: [0] }]);
	});

	it("does not save an alarm the session already has, or a busy block would sync forever", () => {
		const busy: DeviceLinks = { s1: { ...linkWithAlarm.s1, alarms: [] } };
		const review = reviewDeviceEvents(busy, { e1: { startMs: START, endMs: START + HOUR, alarms: [10] } }, sessions(task({ type: "DND", reminderMinutes: [10] })));
		expect(review.reminders).toEqual([]);
	});

	it("rewrites phone alarms over the two-alarm limit", () => {
		const review = reviewDeviceEvents(linkWithAlarm, { e1: { startMs: START, endMs: START + HOUR, alarms: [60, 30, 10] } }, new Map([["s1", task()]]));
		expect(review.reminders).toEqual([]);
		expect(review.restore.has("s1")).toBe(true);
	});

	it("ignores an alarm that did not change", () => {
		const review = reviewDeviceEvents(linkWithAlarm, { e1: { startMs: START, endMs: START + HOUR, alarms: [30] } }, new Map([["s1", task()]]));
		expect(review.reminders).toEqual([]);
	});
});
