import { describe, expect, it } from "vitest";
import { mapPhoneEvent, mapPhoneEvents, type PhoneEvent } from "../device-calendar/import";

const TZ = "Asia/Ho_Chi_Minh";
const base = (over: Partial<PhoneEvent> = {}): PhoneEvent => ({
	id: "ev-1",
	calendarId: "cal-personal",
	title: "Dentist",
	startDate: "2026-12-20T07:00:00.000Z",
	endDate: "2026-12-20T07:50:00.000Z",
	allDay: false,
	availability: "busy",
	status: "confirmed",
	location: " Clinic A ",
	notes: "Bring card",
	...over,
});

describe("mapPhoneEvent", () => {
	it("imports timed busy events as DND with duration snapped up to 15 minutes", () => {
		expect(mapPhoneEvent(base(), TZ)).toEqual({
			externalKey: `device:cal-personal:ev-1:${Date.parse("2026-12-20T07:00:00.000Z")}`,
			type: "DND",
			title: "Dentist",
			scheduledStartTime: "2026-12-20T07:00:00.000Z",
			durationMinutes: 60,
			location: "Clinic A",
			note: "Bring card",
		});
	});

	it("skips canceled, blank, and free timed events", () => {
		expect(mapPhoneEvent(base({ status: "canceled" }), TZ)).toBeNull();
		expect(mapPhoneEvent(base({ title: "   " }), TZ)).toBeNull();
		expect(mapPhoneEvent(base({ availability: "free" }), TZ)).toBeNull();
	});

	it("imports Android UTC-midnight all-day events as HOLIDAY without shifting a day", () => {
		const mapped = mapPhoneEvent(
			base({
				title: "Lan's birthday",
				allDay: true,
				availability: "free",
				startDate: "2026-12-20T00:00:00.000Z",
				endDate: "2026-12-21T00:00:00.000Z",
			}),
			TZ,
		);
		expect(mapped).toMatchObject({
			type: "HOLIDAY",
			title: "Lan's birthday",
			scheduledStartTime: "2026-12-19T17:00:00.000Z",
			durationMinutes: 1440,
		});
	});

	it("imports iOS local-end all-day events (23:59:59) as a single day", () => {
		const mapped = mapPhoneEvent(
			base({
				title: "Christmas",
				allDay: true,
				startDate: "2026-12-24T17:00:00.000Z",
				endDate: "2026-12-25T16:59:59.000Z",
			}),
			TZ,
		);
		expect(mapped).toMatchObject({
			type: "HOLIDAY",
			scheduledStartTime: "2026-12-24T17:00:00.000Z",
			durationMinutes: 1440,
		});
	});

	it("caps timed events at 2400 minutes and dedupes by externalKey", () => {
		const long = mapPhoneEvent(base({ endDate: "2026-12-23T07:00:00.000Z" }), TZ);
		expect(long?.durationMinutes).toBe(2400);
		expect(mapPhoneEvents([base(), base()], TZ)).toHaveLength(1);
	});
});
