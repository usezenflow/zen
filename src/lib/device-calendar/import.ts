import { zonedDate, zonedWallClockToUtc } from "@/core";
import { type DeviceCalendarEventInput, FIXED_SLOT_MINUTES, MAX_TASK_MINUTES } from "@/shared";
import { differenceInCalendarDays, startOfDay } from "date-fns";

const DAY_MS = 86_400_000;
const MIN_MS = 60_000;
const MAX_HOLIDAY_DAYS = 30;
const MAX_TITLE_LEN = 60;
const MAX_LOCATION_LEN = 200;
const MAX_NOTE_LEN = 2000;

/** A non-Zenflow event read from the phone calendar. */
export interface PhoneEvent {
	id: string;
	calendarId: string;
	title: string;
	startDate: string | Date;
	endDate: string | Date;
	allDay: boolean;
	availability?: string | null;
	status?: string | null;
	location?: string | null;
	notes?: string | null;
}

const isUtcMidnight = (ms: number) => ms % DAY_MS === 0;
const clip = (s: string | null | undefined, max: number): string | null => {
	const trimmed = s?.trim();
	return trimmed ? trimmed.slice(0, max) : null;
};

function allDayRange(startMs: number, endMs: number, tz: string): { start: Date; durationMinutes: number } {
	// Android stores all-day events at UTC midnight; read their UTC calendar dates to avoid shifting across zones.
	if (endMs > startMs && isUtcMidnight(startMs) && isUtcMidnight(endMs)) {
		const d = new Date(startMs);
		const wall = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
		const days = Math.min(MAX_HOLIDAY_DAYS, Math.max(1, Math.round((endMs - startMs) / DAY_MS)));
		return { start: zonedWallClockToUtc(wall, tz), durationMinutes: days * 1440 };
	}
	const first = startOfDay(zonedDate(new Date(startMs), tz));
	const last = startOfDay(zonedDate(new Date(Math.max(startMs, endMs - 1)), tz));
	const days = Math.min(MAX_HOLIDAY_DAYS, Math.max(1, differenceInCalendarDays(last, first) + 1));
	return { start: zonedWallClockToUtc(first, tz), durationMinutes: days * 1440 };
}

/** Converts one phone event into a `DEVICE` session payload, or null when skipped. */
export function mapPhoneEvent(ev: PhoneEvent, tz: string): DeviceCalendarEventInput | null {
	if (ev.status === "canceled") return null;
	const title = clip(ev.title, MAX_TITLE_LEN);
	if (!title) return null;
	const startMs = new Date(ev.startDate).getTime();
	const endMs = new Date(ev.endDate).getTime();
	if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return null;
	const externalKey = `device:${ev.calendarId}:${ev.id}:${startMs}`.slice(0, 300);
	const location = clip(ev.location, MAX_LOCATION_LEN);
	const note = clip(ev.notes, MAX_NOTE_LEN);

	if (ev.allDay) {
		const range = allDayRange(startMs, endMs, tz);
		return {
			externalKey,
			type: "HOLIDAY",
			title,
			scheduledStartTime: range.start.toISOString(),
			durationMinutes: range.durationMinutes,
			location,
			note,
		};
	}

	if (ev.availability === "free") return null;
	const rawMinutes = (endMs - startMs) / MIN_MS;
	if (rawMinutes <= 0) return null;
	const snapped = Math.ceil(rawMinutes / FIXED_SLOT_MINUTES) * FIXED_SLOT_MINUTES;
	return {
		externalKey,
		type: "DND",
		title,
		scheduledStartTime: new Date(startMs).toISOString(),
		durationMinutes: Math.min(MAX_TASK_MINUTES, Math.max(FIXED_SLOT_MINUTES, snapped)),
		location,
		note,
	};
}

/** Maps and dedupes phone events by `externalKey`. */
export function mapPhoneEvents(events: PhoneEvent[], tz: string): DeviceCalendarEventInput[] {
	const byKey = new Map<string, DeviceCalendarEventInput>();
	for (const ev of events) {
		const mapped = mapPhoneEvent(ev, tz);
		if (mapped) byKey.set(mapped.externalKey, mapped);
	}
	return [...byKey.values()];
}
