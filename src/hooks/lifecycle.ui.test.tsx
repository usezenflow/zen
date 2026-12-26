// What the hooks do around bursts, late replies, hidden tabs and failures.
import { act, renderHook } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import * as Notifications from "expo-notifications";
import { AppState } from "react-native";
import { dismissNotification, listNotifications } from "@/api/notifications";
import { listSessions, listSessionsSpan, removeSession } from "@/api/tasks";
import { useCalendarSessions } from "@/hooks/use-calendar-sessions";
import { useClash } from "@/hooks/use-clash";
import { useDeviceCalendar } from "@/hooks/use-device-calendar";
import { useIntegrationStore } from "@/hooks/use-integration-store";
import { useLocalNotifications } from "@/hooks/use-local-notifications";
import { useNotificationsStore } from "@/hooks/use-notifications";
import { useNow } from "@/hooks/use-now";
import { useUserStore } from "@/hooks/use-user-store";
import { markNotificationSeen, startLocalPoll } from "@/lib/background-notify";
import { useConnectivity } from "@/lib/connectivity";
import { scheduleDailyLoop } from "@/lib/daily-loop";
import { expoCalendarAdapter } from "@/lib/device-calendar/expo-adapter";
import { EMPTY_STATE } from "@/lib/device-calendar/sync";
import { clearDaySessionCache, notifySessionsMutated } from "@/lib/session-cache";
import { NotificationsService } from "@/server/notifications/notifications.service";
import type { User } from "@/shared";

const mockFocus = { on: true };
jest.mock("expo-router", () => {
	const { useEffect } = require("react");
	return { useFocusEffect: (fn: () => void) => useEffect(() => (mockFocus.on ? fn() : undefined), [fn, mockFocus.on]), useRouter: () => ({}) };
});
jest.mock("expo-secure-store", () => {
	const m = new Map<string, string>();
	return {
		__reset: () => m.clear(),
		AFTER_FIRST_UNLOCK: "afterFirstUnlock",
		getItemAsync: async (k: string) => m.get(k) ?? null,
		setItemAsync: async (k: string, v: string) => { m.set(k, v); },
	};
});
jest.mock("react-native-mmkv", () => ({ createMMKV: () => ({ getString: () => undefined, set: () => {}, remove: () => {}, getAllKeys: () => [] }) }));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }));
jest.mock("expo-background-task", () => ({ registerTaskAsync: jest.fn(async () => {}), BackgroundTaskResult: {} }));
jest.mock("expo-task-manager", () => ({ defineTask: jest.fn(), isTaskDefined: () => true, isTaskRegisteredAsync: async () => true }));
jest.mock("expo-notifications", () => ({ scheduleNotificationAsync: jest.fn(async () => "id") }));
jest.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: jest.fn() }) }));
jest.mock("@/components/capture/clash-sheet", () => ({ ClashSheet: () => null }));
jest.mock("@/components/ui/type-badge", () => ({ TypeBadge: () => null }));
jest.mock("@/api/notifications", () => ({ listNotifications: jest.fn(), dismissNotification: jest.fn() }));
jest.mock("@/api/tasks", () => ({ listSessions: jest.fn(), listSessionsSpan: jest.fn(), removeSession: jest.fn(async () => {}), updateSession: jest.fn() }));
jest.mock("@/api/device-calendar", () => ({ setCalendarTarget: jest.fn(async () => {}), syncDeviceEvents: jest.fn(async () => ({ upserted: 0, removed: 0 })) }));
jest.mock("@/lib/daily-loop", () => ({ scheduleDailyLoop: jest.fn(async () => {}) }));
jest.mock("@/lib/device-calendar/expo-adapter", () => ({
	expoCalendarAdapter: { ensureCalendar: jest.fn(async (kind: string) => kind), listOtherEvents: jest.fn(async () => []), readEvent: jest.fn(), listEvents: jest.fn(async () => []), createEvent: jest.fn(async () => "new"), updateEvent: jest.fn(), deleteEvent: jest.fn() },
}));

const mocked = <T extends (...a: never[]) => unknown>(f: T) => f as unknown as jest.Mock;
const user = { id: "local", lang: "vi", timezone: "Asia/Saigon", defaultReminderMinutes: [], allowNotifications: true } as unknown as User;
/** A promise settled by hand. */
const hand = <T,>() => {
	let resolve!: (v: T) => void, reject!: (e: unknown) => void;
	const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
	return { promise, resolve, reject };
};
const settle = () => act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); });

beforeEach(() => {
	jest.clearAllMocks();
	mockFocus.on = true;
	useUserStore.setState({ user });
	useConnectivity.setState({ online: true, netOnline: true, staleKeys: new Set() });
	clearDaySessionCache();
	mocked(listSessions).mockReset().mockResolvedValue({ sessions: [] });
	mocked(listSessionsSpan).mockReset().mockResolvedValue([]);
	mocked(listNotifications).mockReset().mockResolvedValue({ notifications: [], unreadCount: 0 });
	mocked(dismissNotification).mockReset();
});

const day = new Date(2026, 10, 17);
const calendar = { monthDate: new Date(2026, 10, 1), from: new Date(2026, 9, 26), to: new Date(2026, 11, 6), today: day, tz: "Asia/Saigon" };

it("calendar: a burst of mutations asks once more, not once each", async () => {
	const { unmount } = await renderHook(() => useCalendarSessions({ ...calendar, offline: false }));
	await settle();
	mocked(listSessions).mockClear();
	await act(async () => notifySessionsMutated());
	await settle();
	const one = mocked(listSessions).mock.calls.length;
	mocked(listSessions).mockClear();
	await act(async () => { for (let i = 0; i < 6; i++) notifySessionsMutated(); });
	await settle();
	expect(one).toBeGreaterThan(0);
	expect(mocked(listSessions).mock.calls.length).toBe(2 * one);
	await unmount();
});

it("calendar: reminder rewrites never overlap", async () => {
	const first = hand<void>();
	mocked(scheduleDailyLoop).mockImplementationOnce(() => first.promise);
	const { unmount } = await renderHook(() => useCalendarSessions({ ...calendar, offline: false }));
	await settle();
	await act(async () => notifySessionsMutated());
	await settle();
	expect(scheduleDailyLoop).toHaveBeenCalledTimes(1);
	first.resolve();
	await settle();
	expect(scheduleDailyLoop).toHaveBeenCalledTimes(2);
	await unmount();
});

it("calendar: no network does not poll the data on the phone; a failed load does", async () => {
	const { unmount } = await renderHook(() => useCalendarSessions({ ...calendar, offline: true }));
	await settle();
	mocked(listSessions).mockClear();
	await act(async () => { jest.advanceTimersByTime(60_000); });
	expect(listSessions).not.toHaveBeenCalled();

	mocked(listSessions).mockRejectedValue(new Error("down"));
	await act(async () => notifySessionsMutated());
	await settle();
	mocked(listSessions).mockClear();
	await act(async () => { jest.advanceTimersByTime(16_000); });
	expect(listSessions).toHaveBeenCalled();
	await unmount();
});

it("clock: stops on a hidden tab and catches up when it shows", async () => {
	const { result, rerender, unmount } = await renderHook(() => useNow());
	const start = result.current;
	mockFocus.on = false;
	await rerender(undefined);
	await act(async () => { jest.advanceTimersByTime(90_000); });
	expect(result.current).toBe(start);
	mockFocus.on = true;
	await rerender(undefined);
	expect(result.current.getTime() - start.getTime()).toBeGreaterThanOrEqual(90_000);
	await unmount();
});

it("clash: a load from before the sheet reopened does not answer for the new one", async () => {
	const old = hand<never[]>(), fresh = hand<never[]>();
	mocked(listSessionsSpan).mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
	const { result, rerender, unmount } = await renderHook(({ open }: { open: boolean }) => useClash("Asia/Saigon", open), { initialProps: { open: true } });
	await rerender({ open: false });
	await rerender({ open: true });
	old.resolve([]);
	await settle();
	expect(result.current.ready).toBe(false);
	fresh.resolve([]);
	await settle();
	expect(result.current.ready).toBe(true);
	await unmount();
});

it("inbox: an older failed fetch does not mark a newer good one as failed", async () => {
	const old = hand<never>();
	mocked(listNotifications).mockReturnValueOnce(old.promise);
	const store = useNotificationsStore.getState();
	const first = store.fetchNotifications();
	await store.fetchNotifications("refresh");
	old.reject(new Error("late"));
	await first;
	expect(useNotificationsStore.getState().failed).toBe(false);
});

it("inbox: a failed dismissal shows what the inbox holds, badge included", async () => {
	const row = (id: string) => ({ id, readAt: null }) as never;
	useNotificationsStore.setState({ items: [row("a")], unreadCount: 1 });
	mocked(dismissNotification).mockRejectedValue(new Error("no"));
	mocked(listNotifications).mockResolvedValue({ notifications: [row("b"), row("a")], unreadCount: 2 });
	await expect(useNotificationsStore.getState().dismiss("a")).rejects.toThrow();
	expect(useNotificationsStore.getState()).toMatchObject({ items: [{ id: "b" }, { id: "a" }], unreadCount: 2 });
});

it("accounts: a connect lands even when the list never loaded", () => {
	useIntegrationStore.setState({ integrations: [], loading: false });
	useIntegrationStore.getState().updateIntegration("PORTAL", { connected: true });
	expect(useIntegrationStore.getState().integrations).toMatchObject([{ provider: "PORTAL", connected: true }]);
});

it("phone calendar: an edit made during a sync gets its own sync after it", async () => {
	useDeviceCalendar.setState({ state: { ...EMPTY_STATE, enabled: true }, syncing: false });
	const slow = hand<string>();
	mocked(expoCalendarAdapter.ensureCalendar).mockImplementationOnce(() => slow.promise);
	const running = useDeviceCalendar.getState().syncNow(true);
	await useDeviceCalendar.getState().syncNow(true);
	expect(listSessions).not.toHaveBeenCalled();
	slow.resolve("TASK");
	await running;
	const once = mocked(listSessions).mock.calls.length;
	await settle();
	await settle();
	expect(mocked(listSessions).mock.calls.length).toBe(2 * once);
	expect(useDeviceCalendar.getState().syncing).toBe(false);
});

it("phone calendar: a busy block deleted there goes, a task is written back, and a lost calendar deletes nothing", async () => {
	const startMs = Date.now() + 3_600_000;
	const row = (id: string, type: string) => ({ id, type, title: id, source: "USER", scheduledStartTime: new Date(startMs).toISOString(), durationMinutes: 60, reminderMinutes: [] });
	const link = (kind: "DND" | "TASK") => ({ eventId: `ev-${kind}`, kind, hash: "h", startMs, endMs: startMs + 3_600_000 });
	const calendarIds = { TASK: "TASK", EXAM: "EXAM", ASSIGNMENT: "ASSIGNMENT", LECTURE: "LECTURE", DND: "DND" };
	const sync = async (ids: typeof calendarIds) => {
		useDeviceCalendar.setState({ state: { ...EMPTY_STATE, enabled: true, calendarIds: ids, links: { busy: link("DND"), task: link("TASK") } }, syncing: false });
		await useDeviceCalendar.getState().syncNow(true);
	};
	let rows = [row("busy", "DND"), row("task", "TASK")];
	mocked(listSessions).mockImplementation(async () => ({ sessions: rows }));
	mocked(expoCalendarAdapter.readEvent).mockResolvedValue(null);
	mocked(expoCalendarAdapter.updateEvent).mockRejectedValue(new Error("gone"));

	await sync({ ...calendarIds, DND: "old", TASK: "old" });
	expect(removeSession).not.toHaveBeenCalled();

	mocked(removeSession).mockRejectedValueOnce(new Error("refused"));
	await sync(calendarIds);
	expect(useDeviceCalendar.getState().state.links.busy.eventId).toBe("new"); // still in zen, so written back

	mocked(removeSession).mockClear().mockImplementationOnce(async (id: string) => { rows = rows.filter((r) => r.id !== id); });
	await sync(calendarIds);
	expect(mocked(removeSession).mock.calls).toEqual([["busy"]]);
	const { links } = useDeviceCalendar.getState().state;
	expect(links.busy).toBeUndefined();
	expect(links.task.eventId).toBe("new");
	mocked(expoCalendarAdapter.readEvent).mockReset();
});

it("notices: turned off means none from the background either", async () => {
	const was = AppState.currentState;
	AppState.currentState = "background";
	const { unmount } = await renderHook(() => useLocalNotifications());
	const row = { id: "n", eventName: "marks.updated", title: "T", content: "C", sessionId: null, sentAt: new Date() };
	const raise = () => NotificationsService.listeners.forEach((l) => l("x", row));
	useUserStore.setState({ user: { ...user, allowNotifications: false } });
	raise();
	expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
	useUserStore.setState({ user });
	raise();
	expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
	await settle();
	AppState.currentState = was;
	await unmount();
});

it("notices: a burst keeps the newest baseline, readable while the phone is locked", async () => {
	const key = "zenflow.notify.seen";
	const set = jest.spyOn(SecureStore, "setItemAsync");
	markNotificationSeen("2026-11-17T03:00:02.000Z");
	markNotificationSeen("2026-11-17T03:00:01.000Z");
	await settle();
	expect(await SecureStore.getItemAsync(key)).toBe("2026-11-17T03:00:02.000Z");
	set.mockClear();
	await startLocalPoll(); // an older build's baseline is written back in the new class
	expect(set).toHaveBeenCalledWith(key, "2026-11-17T03:00:02.000Z", { keychainAccessible: "afterFirstUnlock" });
	set.mockRestore();
});
