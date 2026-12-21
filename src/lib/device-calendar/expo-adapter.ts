import { SESSION_TONES, SESSION_TYPE_TONE } from "@/core";
import * as Calendar from "expo-calendar";
import { Platform } from "react-native";
import { allTranslations, t } from "@/lib/i18n";
import { withTimeout } from "@/lib/with-timeout";
import { CALENDAR_KINDS, type CalendarKind, type DeviceEventSpec } from "./plan";
import type { CalendarAdapter } from "./sync";

/** The phone says "not found" for an event that was deleted; anything else is a read that failed. */
const GONE = /not found|does not exist|no such/i;

/** The phone colours a calendar, so each type gets its own. Colours are the session tones. */
const tone = (kind: CalendarKind) => SESSION_TONES[SESSION_TYPE_TONE[kind]].base.light;
const CALENDARS: Record<CalendarKind, { title: string; color: string }> = {
	TASK: { title: "Zenflow", color: tone("TASK") },
	EXAM: { title: "Exams", color: tone("EXAM") },
	ASSIGNMENT: { title: "Assignments", color: tone("ASSIGNMENT") },
	LECTURE: { title: "Classes", color: tone("LECTURE") },
	DND: { title: "Busy", color: tone("DND") },
};
/** The calendar's name on the phone, in the app language. */
const calendarTitle = (kind: CalendarKind) => t(CALENDARS[kind].title);
/** Every name a Zenflow calendar may carry, whatever language it was made in. */
const calendarTitles = (kind: CalendarKind) => allTranslations(CALENDARS[kind].title);

function details(spec: DeviceEventSpec) {
	return {
		title: spec.title,
		startDate: spec.startDate,
		endDate: spec.endDate,
		timeZone: spec.timeZone,
		location: spec.location ?? undefined,
		notes: spec.notes,
		availability: Calendar.Availability.BUSY,
		alarms: spec.alarms.filter((minutes) => minutes > 0).map((minutes) => ({ relativeOffset: -minutes })),
	};
}

/** The phone's calendar through `expo-calendar`: a local "Zenflow" calendar that only Zenflow writes to. */
export const expoCalendarAdapter: CalendarAdapter = {
	async requestPermission() {
		try {
			const res = await withTimeout(Calendar.requestCalendarPermissions(), 30_000);
			return res.granted;
		} catch {
			return false;
		}
	},

	async ensureCalendar(kind, existingId) {
		const { color } = CALENDARS[kind];
		const title = calendarTitle(kind);
		const calendars = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
		// ownerAccount is the title only on calendars Zenflow made (Android; iOS has no ownerAccount), so a lost id adopts those.
		// shortcut: the task calendar also adopts by title alone to keep iOS working, upgrade once iOS has a marker.
		const names = calendarTitles(kind);
		const found =
			calendars.find((calendar) => calendar.id === existingId) ??
			calendars.find(
				(calendar) => calendar.allowsModifications && names.includes(calendar.title) && (kind === "TASK" || calendar.ownerAccount === calendar.title),
			);
		// Recolours calendars made before the session tones; a failed recolour keeps the old colour.
		if (found) {
			if (found.color?.toUpperCase() !== color) {
				await (await Calendar.ExpoCalendar.get(found.id)).update({ color }).catch(() => undefined);
			}
			return found.id;
		}

		const source = Platform.OS === "ios" ? Calendar.getDefaultCalendarSync().source : { isLocalAccount: true, name: title, type: Calendar.SourceType.LOCAL };
		const created = await Calendar.createCalendar({
			title,
			color,
			entityType: Calendar.EntityTypes.EVENT,
			source,
			name: title,
			ownerAccount: title,
			accessLevel: Calendar.CalendarAccessLevel.OWNER,
		});
		return created.id;
	},

	async createEvent(calendarId, spec) {
		const calendar = await Calendar.ExpoCalendar.get(calendarId);
		return (await calendar.createEvent(details(spec))).id;
	},

	async readEvent(eventId) {
		try {
			const event = await Calendar.ExpoCalendarEvent.get(eventId);
			const alarms = (event.alarms ?? []).flatMap((alarm) =>
				typeof alarm.relativeOffset === "number" ? [Math.max(0, Math.round(-alarm.relativeOffset))] : [],
			);
			return {
				startMs: new Date(event.startDate).getTime(),
				endMs: new Date(event.endDate).getTime(),
				alarms: [...new Set(alarms)].sort((a, b) => b - a),
			};
		} catch (error) {
			// Only a deleted event is rewritten; a read that failed is left alone this time.
			// shortcut: relies on the platform's "not found" wording, check it on both OSes.
			return GONE.test(String((error as Error)?.message ?? "")) ? null : undefined;
		}
	},

	async updateEvent(eventId, spec) {
		const event = await Calendar.ExpoCalendarEvent.get(eventId);
		await event.update(details(spec));
	},

	async deleteEvent(eventId) {
		const event = await Calendar.ExpoCalendarEvent.get(eventId);
		await event.delete();
	},

	async deleteCalendar(calendarId) {
		const calendar = await Calendar.ExpoCalendar.get(calendarId);
		await calendar.delete();
	},

	async listOtherEvents(excludeCalendarIds, from, to) {
		const excluded = new Set(excludeCalendarIds);
		const allNames = new Set(CALENDAR_KINDS.flatMap((kind) => calendarTitles(kind)));
		const calendars = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
		const others = calendars.filter(
			(calendar) => !excluded.has(calendar.id) && !(calendar.ownerAccount && allNames.has(calendar.title) && calendar.ownerAccount === calendar.title),
		);
		if (!others.length) return [];
		const events = await Calendar.listEvents(others, from, to);
		return events.map((event) => ({
			id: event.id,
			calendarId: event.calendarId,
			title: event.title,
			startDate: event.startDate,
			endDate: event.endDate,
			allDay: event.allDay,
			availability: event.availability,
			status: event.status,
			location: event.location,
			notes: event.notes,
		}));
	},
};
