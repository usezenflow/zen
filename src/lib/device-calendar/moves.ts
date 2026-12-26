import { FIXED_SLOT_MINUTES, isFlexible, MAX_REMINDER_MINUTES, MAX_SESSION_REMINDERS, type Session, SLOT_MINUTES } from "@/shared";
import type { DeviceLinks } from "./plan";

export interface PhoneTimes {
	startMs: number;
	endMs: number;
	/** Minutes before start of each alarm, largest first; empty when there is none. */
	alarms?: number[];
}

/** A phone edit the server should accept as a user move (a MOVE signal). */
export interface DeviceMove {
	key: string;
	startMs: number;
	durationMinutes: number;
}

/** A phone edit of the alarms the server should store on the session. */
export interface DeviceReminder {
	key: string;
	minutes: number[];
}

export interface DeviceReview {
	moves: DeviceMove[];
	reminders: DeviceReminder[];
	/** Busy blocks deleted on the phone: Zenflow deletes them too. */
	removed: string[];
	/** Links whose phone event is rewritten from Zenflow: the phone edit is not kept. */
	restore: Set<string>;
}

/** Keeps the phone's moves, alarms and deleted busy blocks the server can take; every other phone edit is rewritten from Zenflow. */
export function reviewDeviceEvents(links: DeviceLinks, phone: Record<string, PhoneTimes | null | undefined>, sessions: Map<string, Session>): DeviceReview {
	const review: DeviceReview = { moves: [], reminders: [], removed: [], restore: new Set() };
	for (const [key, link] of Object.entries(links)) {
		const device = phone[link.eventId];
		// Not read this time (an error): leave the event alone.
		if (device === undefined) continue;
		const session = sessions.get(key);
		const dbStart = session?.scheduledStartTime ? Date.parse(session.scheduledStartTime) : null;
		// Deleted on the phone: a busy block goes; anything else, or one Zenflow moved since, is written again.
		if (device === null) {
			if (session?.type === "DND" && dbStart === link.startMs) review.removed.push(key);
			else review.restore.add(key);
			continue;
		}
		// Gone from the database: the sync removes the event.
		if (!session) continue;

		const alarmChanged = device.alarms !== undefined && link.alarms !== undefined && device.alarms.join() !== link.alarms.join();
		if (alarmChanged) {
			const alarms = device.alarms!;
			const fits = alarms.length <= MAX_SESSION_REMINDERS && alarms.every((minutes) => minutes >= 0 && minutes <= MAX_REMINDER_MINUTES);
			if (fits) {
				// Every alarm deleted on the phone is no reminder (0), not the default one.
				const minutes = alarms.length ? alarms : [0];
				// Saved already: a busy block is written without alarms, so its link never catches up, and each save starts another sync.
				if (minutes.join() !== session.reminderMinutes.join()) review.reminders.push({ key, minutes });
			} else {
				review.restore.add(key);
				continue;
			}
		}

		const changed = device.startMs !== link.startMs || (link.endMs !== undefined && device.endMs !== link.endMs);
		if (!changed) continue;

		const movable = isFlexible(session) && dbStart === link.startMs;
		if (!movable) {
			review.restore.add(key);
			continue;
		}

		// Flexible sessions snap to the 30 minute grid; fixed ones keep the 15 minute import grid.
		const step = isFlexible(session) ? SLOT_MINUTES : FIXED_SLOT_MINUTES;
		const stepMs = step * 60_000;
		const startMs = Math.round(device.startMs / stepMs) * stepMs;
		const durationMinutes = Math.max(step, Math.round((device.endMs - device.startMs) / stepMs) * step);
		if (startMs === link.startMs && durationMinutes === session.durationMinutes) {
			review.restore.add(key);
			continue;
		}
		review.moves.push({ key, startMs, durationMinutes });
	}
	return review;
}
