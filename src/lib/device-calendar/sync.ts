import type { Session } from "@/shared";
import type { PhoneEvent } from "./import";
import type { PhoneTimes } from "./moves";
import { buildSpecs, CALENDAR_KINDS, type CalendarKind, type DeviceEventSpec, type DeviceLinks, type PlanContext, planSync } from "./plan";

/** The phone's calendar, as the sync needs it. The Expo implementation is in `expo-adapter.ts`. */
export interface CalendarAdapter {
	/** Asks for access; true when granted. */
	requestPermission(): Promise<boolean>;
	/** The id of the Zenflow calendar for `kind`, creating it when `existingId` is missing or gone. */
	ensureCalendar(kind: CalendarKind, existingId: string | null): Promise<string>;
	createEvent(calendarId: string, spec: DeviceEventSpec): Promise<string>;
	/**
	 * Start, end and alarms of an event as the phone holds it. Null when it
	 * is gone; undefined when it could not be read this time.
	 */
	readEvent(eventId: string): Promise<PhoneTimes | null | undefined>;
	/** The events of one Zenflow calendar. Rejects when the calendar is gone. */
	listEvents(calendarId: string, from: Date, to: Date): Promise<{ id: string; title: string; startMs: number }[]>;
	/** Rejects when the event no longer exists. */
	updateEvent(eventId: string, spec: DeviceEventSpec): Promise<void>;
	deleteEvent(eventId: string): Promise<void>;
	deleteCalendar(calendarId: string): Promise<void>;
	/** Events from every phone calendar except Zenflow's own. */
	listOtherEvents(excludeCalendarIds: string[], from: Date, to: Date): Promise<PhoneEvent[]>;
}

export interface DeviceCalendarState {
	enabled: boolean;
	calendarIds: Record<CalendarKind, string | null>;
	links: DeviceLinks;
	/** Epoch ms of the last completed sync. */
	syncedAt: number | null;
}

export const EMPTY_STATE: DeviceCalendarState = {
	enabled: false,
	calendarIds: { TASK: null, EXAM: null, ASSIGNMENT: null, LECTURE: null, DND: null },
	links: {},
	syncedAt: null,
};

export interface SyncResult {
	state: DeviceCalendarState;
	created: number;
	updated: number;
	removed: number;
	failed: number;
}

/** The links without those of `kind`: its calendar was deleted on the phone, and its events with it. */
export function withoutKind(links: DeviceLinks, kind: CalendarKind): DeviceLinks {
	return Object.fromEntries(Object.entries(links).filter(([, link]) => (link.kind ?? "TASK") !== kind));
}

/**
 * What the phone holds for the linked `sessions`, by event id. An event is null only when its calendar is there without it:
 * the phone may give an event a new id, which the returned links follow.
 */
export async function readPhone(
	adapter: CalendarAdapter,
	calendarIds: DeviceCalendarState["calendarIds"],
	links: DeviceLinks,
	sessions: Map<string, Session>,
	window: Pick<PlanContext, "from" | "to">,
): Promise<{ phone: Record<string, PhoneTimes | null | undefined>; links: DeviceLinks }> {
	const next = { ...links };
	const entries = Object.entries(links).filter(([key]) => sessions.has(key));
	const times = await Promise.all(entries.map(([, link]) => adapter.readEvent(link.eventId)));
	const phone = Object.fromEntries(entries.map(([, link], index) => [link.eventId, times[index]]));
	const linked = new Set(Object.values(links).map((link) => link.eventId));
	for (const [key, link] of entries) {
		const calendarId = calendarIds[link.kind ?? "TASK"];
		if (phone[link.eventId] !== null || !calendarId) continue;
		const events = await adapter.listEvents(calendarId, window.from, window.to).catch(() => null);
		const title = sessions.get(key)?.title;
		const eventId = events?.find((e) => e.id === link.eventId || (!linked.has(e.id) && (e.startMs === link.startMs || e.title === title)))?.id;
		if (events && !eventId) continue;
		phone[link.eventId] = undefined;
		if (!eventId) continue;
		linked.add(eventId);
		next[key] = { ...link, eventId };
	}
	return { phone, links: next };
}

/** Makes the phone's Zenflow calendars match `sessions`; one failed event does not stop the rest. */
export async function syncDeviceCalendar(
	adapter: CalendarAdapter,
	state: DeviceCalendarState,
	sessions: Session[],
	ctx: PlanContext,
	now: number = Date.now(),
	/** Called after each new event: an app killed mid-sync must know what it already wrote, or it writes it twice. */
	onCreate?: (links: DeviceLinks) => void,
): Promise<SyncResult> {
	const calendarIds: Record<CalendarKind, string> = { TASK: "", EXAM: "", ASSIGNMENT: "", LECTURE: "", DND: "" };
	let links: DeviceLinks = { ...state.links };
	for (const kind of CALENDAR_KINDS) {
		const before = state.calendarIds[kind];
		calendarIds[kind] = await adapter.ensureCalendar(kind, before);
		if (before && before !== calendarIds[kind]) links = withoutKind(links, kind);
	}
	const specs = buildSpecs(sessions, ctx);
	// Exams and assignments used to share the task calendar: move them to their own.
	for (const spec of specs) {
		const existing = links[spec.key];
		if (!existing || (existing.kind ?? "TASK") === spec.kind) continue;
		await adapter.deleteEvent(existing.eventId).catch(() => undefined);
		delete links[spec.key];
	}
	const plan = planSync(specs, links, ctx);
	const result = { created: 0, updated: 0, removed: 0, failed: 0 };

	const link = (spec: DeviceEventSpec, eventId: string) => {
		links[spec.key] = {
			eventId,
			kind: spec.kind,
			hash: spec.hash,
			startMs: spec.startDate.getTime(),
			endMs: spec.endDate.getTime(),
			alarms: spec.alarms,
		};
	};
	const create = async (spec: DeviceEventSpec) => {
		link(spec, await adapter.createEvent(calendarIds[spec.kind], spec));
		result.created++;
		onCreate?.({ ...links });
	};

	for (const spec of plan.create) {
		try {
			await create(spec);
		} catch {
			result.failed++;
		}
	}
	for (const { spec, eventId } of plan.update) {
		try {
			await adapter.updateEvent(eventId, spec);
			link(spec, eventId);
			result.updated++;
		} catch {
			// The event was deleted on the phone: write it again.
			try {
				await create(spec);
			} catch {
				result.failed++;
			}
		}
	}
	for (const { key, eventId } of plan.remove) {
		try {
			await adapter.deleteEvent(eventId);
		} catch {
			// Already gone: the link goes either way.
		}
		delete links[key];
		result.removed++;
	}

	return { ...result, state: { ...state, calendarIds, links, syncedAt: now } };
}

/** Turns the sync off and takes the Zenflow calendar, with its events, off the phone. */
export async function removeDeviceCalendar(adapter: CalendarAdapter, state: DeviceCalendarState): Promise<DeviceCalendarState> {
	for (const id of Object.values(state.calendarIds)) {
		if (!id) continue;
		try {
			await adapter.deleteCalendar(id);
		} catch {
			// Gone already.
		}
	}
	return { ...EMPTY_STATE };
}
