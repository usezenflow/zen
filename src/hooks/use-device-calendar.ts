import type { Session } from "@/shared";
import { addDays } from "date-fns";
import { useEffect } from "react";
import { AppState } from "react-native";
import { create } from "zustand";
import { setCalendarTarget, syncDeviceEvents } from "@/api/device-calendar";
import { listSessions, removeSession, updateSession } from "@/api/tasks";
import { useUserStore } from "@/hooks/use-user-store";
import { useConnectivity } from "@/lib/connectivity";
import { debugLog } from "@/lib/debug-log";
import { expoCalendarAdapter } from "@/lib/device-calendar/expo-adapter";
import { mapPhoneEvents } from "@/lib/device-calendar/import";
import { reviewDeviceEvents } from "@/lib/device-calendar/moves";
import { CALENDAR_KINDS, type DeviceLinks, listRanges, type PlanContext } from "@/lib/device-calendar/plan";
import { type DeviceCalendarState, EMPTY_STATE, readPhone, removeDeviceCalendar, syncDeviceCalendar, withoutKind } from "@/lib/device-calendar/sync";
import { deviceCalendarStore } from "@/lib/device-calendar-store";
import { locale, t } from "@/lib/i18n";
import { notifySessionsMutated, subscribeToSessionMutations } from "@/lib/session-cache";

const BACK_DAYS = 1;
const AHEAD_DAYS = 45;
/** Foreground syncs closer together than this are skipped. */
const MIN_INTERVAL_MS = 2 * 60_000;
/** Edits arrive in bursts; sync once after they settle. */
const EDIT_DEBOUNCE_MS = 3_000;
/** The server lists at most this many days (both ends included) per request. */
const LIST_MAX_DAYS = 30;

/** Prevents our own imported-event refresh from re-triggering another device sync. */
let notifyingHome = false;
/** An edit asked for a sync while one ran: that one read the schedule before the edit, so another follows. */
let syncAgain = false;
const refreshHome = () => {
	notifyingHome = true;
	try {
		notifySessionsMutated();
	} finally {
		notifyingHome = false;
	}
};

type Store = {
	state: DeviceCalendarState;
	syncing: boolean;
	/** Loads the saved state for `userId`. */
	hydrate: (userId: string | null) => void;
	/** Turns the sync on. "denied": the phone refuses access. "failed": the server could not be reached. */
	enable: () => Promise<"ok" | "denied" | "failed">;
	disable: () => Promise<void>;
	/** Syncs now; without `force`, recent syncs are skipped. */
	syncNow: (force?: boolean) => Promise<void>;
};

/** The whole sync window, in requests of at most `LIST_MAX_DAYS` days, deduped. */
export async function fetchWindow(now: Date): Promise<Session[]> {
	const ranges = listRanges(addDays(now, -BACK_DAYS), addDays(now, AHEAD_DAYS), LIST_MAX_DAYS);
	const pages = await Promise.all(ranges.map(([from, to]) => listSessions(from, to)));
	const byId = new Map<string, Session>();
	for (const page of pages) for (const session of page.sessions) byId.set(session.id, session);
	return [...byId.values()];
}

/**
 * Applies phone edits before the push: a moved task is a MOVE the server records, a deleted busy block is deleted; everything else the phone changed is rewritten.
 * Returns the links to keep and the window again when the server took a change.
 */
async function pullPhoneEdits(
	calendarIds: DeviceCalendarState["calendarIds"],
	links: DeviceLinks,
	sessions: Session[],
	ctx: PlanContext,
	now: Date,
): Promise<{ links: DeviceLinks; sessions: Session[] }> {
	const byId = new Map(sessions.map((session) => [session.id, session]));
	const { phone, links: next } = await readPhone(expoCalendarAdapter, calendarIds, links, byId, ctx);
	const review = reviewDeviceEvents(links, phone, byId);
	for (const key of review.restore) next[key] = { ...next[key], hash: "" };
	let moved = false;
	for (const move of review.moves) {
		try {
			await updateSession(move.key, {
				scheduledStartTime: new Date(move.startMs).toISOString(),
				durationMinutes: move.durationMinutes,
			});
			moved = true;
		} catch {
			// Rejected (a conflict, or the task changed): Zenflow's time stands.
			next[move.key] = { ...next[move.key], hash: "" };
		}
	}
	for (const reminder of review.reminders) {
		try {
			await updateSession(reminder.key, { reminderMinutes: reminder.minutes });
			moved = true;
		} catch {
			next[reminder.key] = { ...next[reminder.key], hash: "" };
		}
	}
	for (const key of review.removed) {
		try {
			await removeSession(key);
			moved = true;
		} catch {
			// Still in Zenflow, so back on the phone.
			next[key] = { ...next[key], hash: "" };
		}
	}
	return { links: next, sessions: moved ? await fetchWindow(now) : sessions };
}

/** Writes the sessions to the phone's Zenflow calendars and returns the new sync state. */
async function pushSchedule(
	before: DeviceCalendarState,
	calendarIds: DeviceCalendarState["calendarIds"],
	links: DeviceLinks,
	sessions: Session[],
	ctx: PlanContext,
	onCreate: (links: DeviceLinks) => void,
): Promise<DeviceCalendarState> {
	const result = await syncDeviceCalendar(expoCalendarAdapter, { ...before, calendarIds, links }, sessions, ctx, undefined, onCreate);
	return result.state;
}

export const useDeviceCalendar = create<Store>((set, get) => {
	const userId = () => useUserStore.getState().user?.id ?? null;
	const persist = (state: DeviceCalendarState) => {
		const id = userId();
		if (id) deviceCalendarStore.save(id, state);
		set({ state });
	};

	return {
		state: { ...EMPTY_STATE },
		syncing: false,

		hydrate: (id) => set({ state: id ? deviceCalendarStore.load(id) : { ...EMPTY_STATE } }),

		enable: async () => {
			if (!(await expoCalendarAdapter.requestPermission())) return "denied";
			try {
				await setCalendarTarget("DEVICE");
			} catch {
				return "failed";
			}
			persist({ ...get().state, enabled: true });
			// Not awaited: a slow sync must not hold the tap's spinner.
			void get().syncNow(true);
			return "ok";
		},

		disable: async () => {
			const now = new Date();
			persist(await removeDeviceCalendar(expoCalendarAdapter, get().state));
			const cleared = await syncDeviceEvents({
				from: addDays(now, -BACK_DAYS).toISOString(),
				to: addDays(now, AHEAD_DAYS).toISOString(),
				events: [],
			}).catch(() => ({ upserted: 0, removed: 0 }));
			if (cleared.removed) refreshHome();
			await setCalendarTarget("NONE").catch(() => undefined);
		},

		syncNow: async (force = false) => {
			const { state, syncing } = get();
			const user = useUserStore.getState().user;
			if (!state.enabled || !user) return;
			if (syncing) {
				if (force) syncAgain = true;
				return;
			}
			if (!force && state.syncedAt && Date.now() - state.syncedAt < MIN_INTERVAL_MS) return;
			if (!useConnectivity.getState().online) return;

			set({ syncing: true });
			try {
				const now = new Date();
				const ctx: PlanContext = {
					timeZone: user.timezone,
					defaultReminderMinutes: user.defaultReminderMinutes,
					from: addDays(now, -BACK_DAYS),
					to: addDays(now, AHEAD_DAYS),
					locale: locale(),
					dueText: (when: string) => t("Due {when}", { when }),
				};
				const before = get().state;
				// Saves each calendar id as soon as it exists: a later failure must not orphan it, or the next sync creates another.
				const calendarIds = { ...before.calendarIds };
				for (const kind of CALENDAR_KINDS) {
					const had = calendarIds[kind];
					calendarIds[kind] = await expoCalendarAdapter.ensureCalendar(kind, had);
					// Links into a lost calendar go in the same write as its new id, or the next sync takes its events for deleted ones.
					const links = had && had !== calendarIds[kind] ? withoutKind(get().state.links, kind) : get().state.links;
					persist({ ...get().state, calendarIds: { ...calendarIds }, links });
				}
				const sessions = await fetchWindow(now);
				const pulled = await pullPhoneEdits(calendarIds, get().state.links, sessions, ctx, now);
				// Pull phone edits on Zenflow events before importing other calendars, so conflict moves are not pulled back as user edits.
				const otherEvents = await expoCalendarAdapter.listOtherEvents(
					Object.values(calendarIds).filter((id): id is string => !!id),
					ctx.from,
					ctx.to,
				);
				const imported = await syncDeviceEvents({
					from: ctx.from.toISOString(),
					to: ctx.to.toISOString(),
					events: mapPhoneEvents(otherEvents, ctx.timeZone),
				});
				const resolved = imported.upserted || imported.removed ? await fetchWindow(now) : pulled.sessions;
				const next = await pushSchedule(before, calendarIds, pulled.links, resolved, ctx, (links) => {
					if (get().state.enabled) deviceCalendarStore.save(user.id, { ...get().state, links });
				});
				// Turned off while this ran: take back what it wrote instead of turning it on again.
				persist(get().state.enabled ? next : await removeDeviceCalendar(expoCalendarAdapter, next));
				if (imported.upserted || imported.removed) refreshHome();
			} catch (error) {
				// Offline or permission revoked: the next trigger tries again.
				debugLog("device-calendar sync failed", String(error));
			} finally {
				set({ syncing: false });
				if (syncAgain) {
					syncAgain = false;
					void get().syncNow(true);
				}
			}
		},
	};
});

/** Keeps the phone calendar current: on launch, on return to the app and after edits. */
export function useDeviceCalendarSync(): void {
	const userId = useUserStore((s) => s.user?.id ?? null);

	useEffect(() => {
		const { hydrate, syncNow } = useDeviceCalendar.getState();
		hydrate(userId);
		if (!userId) return;
		void syncNow();

		const app = AppState.addEventListener("change", (status) => {
			if (status === "active") void syncNow();
		});
		let timer: ReturnType<typeof setTimeout> | undefined;
		const edits = subscribeToSessionMutations(() => {
			if (notifyingHome) return;
			clearTimeout(timer);
			timer = setTimeout(() => void syncNow(true), EDIT_DEBOUNCE_MS);
		});
		return () => {
			app.remove();
			edits();
			clearTimeout(timer);
		};
	}, [userId]);
}
