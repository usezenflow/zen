import { type NotificationDto, notificationCategory, notificationEventKind, pushCategoryFor, pushChannelId, pushSoundFile, pushToneFor } from "@/shared";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { create } from "zustand";
import { dismissNotification, listNotifications, markNotificationActionTaken, markNotificationRead, subscribeNotificationsStream } from "@/api/notifications";
import { getSessionDetails } from "@/api/tasks";
import { useToast } from "@/components/ui/toast";
import { useUserStore } from "@/hooks/use-user-store";
import { markNotificationSeen } from "@/lib/background-notify";
import { t } from "@/lib/i18n";
import { goToCalendar } from "@/lib/nav";
import { notificationToastVisual } from "@/lib/notification-visual";
import { claimNotification, LOCAL_NOTIFICATION_SOURCE } from "@/lib/push";
import { movedToast, rescheduleWithToast } from "@/lib/reschedule-toast";
import { notifySessionsMutated } from "@/lib/session-cache";

interface NotificationsState {
	items: NotificationDto[];
	unreadCount: number;
	loading: boolean;
	/** The last fetch failed. */
	failed: boolean;
	refreshing: boolean;
	initialized: boolean;
	fetchNotifications: (mode?: "initial" | "refresh") => Promise<void>;
	addNotification: (n: NotificationDto) => void;
	dismiss: (id: string) => Promise<void>;
	dismissMany: (ids: string[]) => Promise<void>;
	clearAll: () => Promise<void>;
	markRead: (id: string) => Promise<void>;
	markAllRead: () => Promise<void>;
	/** The row's plan was undone: stamp it acted on and drop its button. */
	markUndone: (id: string) => void;
}

const INITIAL_NOTIFICATIONS_STATE = {
	items: [],
	unreadCount: 0,
	loading: true,
	failed: false,
	refreshing: false,
	initialized: false,
} satisfies Partial<NotificationsState>;

let inboxRequestVersion = 0;

/** Inbox state and actions; the SSE stream and REST calls both write here. */
export const useNotificationsStore = create<NotificationsState>((set, get) => ({
	...INITIAL_NOTIFICATIONS_STATE,

	fetchNotifications: async (mode = "initial") => {
		const recipient = useUserStore.getState().user;
		if (!recipient) return;
		const version = ++inboxRequestVersion;
		if (mode === "refresh") set({ refreshing: true });
		try {
			const res = await listNotifications({ limit: 50 });
			const current = useUserStore.getState().user;
			if (version !== inboxRequestVersion || current?.id !== recipient.id || current.lang !== recipient.lang) return;
			set({
				items: res.notifications,
				unreadCount: res.unreadCount,
				initialized: true,
				failed: false,
			});
		} catch (err) {
			console.warn("[notifications] Failed to fetch:", err);
			if (version === inboxRequestVersion) set({ failed: true }); // a newer fetch may have landed already
		} finally {
			if (version === inboxRequestVersion) {
				set({ loading: false, refreshing: false });
			}
		}
	},

	addNotification: (n: NotificationDto) => {
		set((state) => {
			const prev = state.items.find((x) => x.id === n.id);
			return {
				items: [{ ...n, readAt: null }, ...state.items.filter((x) => x.id !== n.id)],
				unreadCount: state.unreadCount + (prev && !prev.readAt ? 0 : 1),
			};
		});
	},

	dismiss: async (id: string) => {
		const prevItems = get().items;
		const target = prevItems.find((x) => x.id === id);
		if (!target) return;

		// Optimistic removal
		set((state) => ({
			items: state.items.filter((x) => x.id !== id),
			unreadCount: !target.readAt ? Math.max(0, state.unreadCount - 1) : state.unreadCount,
		}));

		try {
			await dismissNotification(id);
		} catch {
			// The inbox itself says what is left: the old list would undo a dismissal that worked and drop newer rows.
			await get().fetchNotifications("refresh");
			throw new Error(t("Couldn't dismiss notification"));
		}
	},

	dismissMany: async (ids: string[]) => {
		if (ids.length === 0) return;
		const prevItems = get().items;
		const idsSet = new Set(ids);
		const unreadRemoved = prevItems.filter((x) => idsSet.has(x.id) && !x.readAt).length;

		set((state) => ({
			items: state.items.filter((x) => !idsSet.has(x.id)),
			unreadCount: Math.max(0, state.unreadCount - unreadRemoved),
		}));

		try {
			await Promise.all(ids.map((id) => dismissNotification(id)));
		} catch {
			// The inbox itself says what is left: the old list would undo a dismissal that worked and drop newer rows.
			await get().fetchNotifications("refresh");
			throw new Error(t("Couldn't dismiss notifications"));
		}
	},

	clearAll: async () => {
		const prevItems = get().items;
		if (prevItems.length === 0) return;
		const allIds = prevItems.map((x) => x.id);

		set({ items: [], unreadCount: 0 });

		try {
			await Promise.all(allIds.map((id) => dismissNotification(id)));
		} catch {
			// The inbox itself says what is left: the old list would undo a dismissal that worked and drop newer rows.
			await get().fetchNotifications("refresh");
			throw new Error(t("Couldn't clear notifications"));
		}
	},

	markRead: async (id: string) => {
		const target = get().items.find((x) => x.id === id);
		if (!target || target.readAt) return;

		set((state) => ({
			items: state.items.map((x) => (x.id === id ? { ...x, readAt: new Date().toISOString() } : x)),
			unreadCount: Math.max(0, state.unreadCount - 1),
		}));

		try {
			await markNotificationRead(id);
		} catch {
			// Best-effort
		}
	},

	markUndone: (id) => {
		set((state) => ({
			items: state.items.map((x) => (x.id === id ? { ...x, planId: null, actionTakenAt: new Date().toISOString() } : x)),
		}));
		markNotificationActionTaken(id).catch(() => {});
	},

	markAllRead: async () => {
		const unread = get().items.filter((x) => !x.readAt);
		if (unread.length === 0) return;

		set((state) => ({
			items: state.items.map((x) => (x.readAt ? x : { ...x, readAt: new Date().toISOString() })),
			unreadCount: 0,
		}));

		await Promise.allSettled(unread.map((x) => markNotificationRead(x.id)));
	},
}));

/**
 * Jump to session edit modal with deleted-session guard (GET /sessions/:id).
 * If the session was deleted, displays an error toast instead of routing.
 */

/**
 * Jump directly to the calendar Week view and open this session for editing.
 */
export async function viewSessionOnCalendar(
	sessionId: string,
	router: ReturnType<typeof useRouter>,
	toast: ReturnType<typeof useToast>["toast"],
	notificationId?: string,
	/** The notification's own day (its `eventEndsAt`); skips the session lookup. */
	date?: string,
) {
	if (notificationId) {
		markNotificationActionTaken(notificationId).catch(() => {});
	}
	if (date) {
		goToCalendar(router, { date, edit: sessionId });
		return;
	}
	try {
		const session = await getSessionDetails(sessionId);
		const targetDate = session.scheduledStartTime ?? session.createdAt;
		goToCalendar(router, { date: targetDate, edit: session.id });
	} catch {
		// Rows stored before their day was kept have no date; the day they
		// arrived on is the closest place to land.
		if (notificationId) {
			const row = useNotificationsStore.getState().items.find((i) => i.id === notificationId);
			if (row) {
				goToCalendar(router, { date: row.sentAt, edit: sessionId });
				return;
			}
		}
		toast({
			title: t("Couldn't find that item"),
			description: t("Try again later."),
			variant: "destructive",
			icon: "calendar-x",
		});
	}
}

/**
 * Headless subscription hook mounted in root layout:
 * - Subscribes to live SSE stream (/notifications/stream).
 * - Shows a tap-to-act toast when a new notification arrives while the app is foregrounded.
 * - Refetches on AppState -> "active" for catch-up.
 */
export function useNotificationsSubscription(): void {
	const router = useRouter();
	const { toast } = useToast();
	const userId = useUserStore((s) => s.user?.id ?? null);
	const addNotification = useNotificationsStore((s) => s.addNotification);
	const fetchNotifications = useNotificationsStore((s) => s.fetchNotifications);
	const initialized = useNotificationsStore((s) => s.initialized);

	const latestRef = useRef({ router, toast });
	latestRef.current = { router, toast };

	// Initial load
	useEffect(() => {
		if (userId && !initialized) {
			fetchNotifications("initial");
		}
	}, [userId, initialized, fetchNotifications]);

	// Catch-up refetch on AppState active
	useEffect(() => {
		if (!userId) return;
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") {
				fetchNotifications("refresh");
			}
		});
		return () => sub.remove();
	}, [userId, fetchNotifications]);

	// Live SSE stream connection
	const streamOpenedRef = useRef(false);
	useEffect(() => {
		if (!userId) return;
		streamOpenedRef.current = false;

		const unsubscribe = subscribeNotificationsStream({
			onProfile: ({ name }) => {
				const current = useUserStore.getState().user;
				if (current && current.name !== name) useUserStore.getState().updateUser({ ...current, name });
			},
			onNotification: (n) => {
				addNotification(n);

				// A sync watcher wrote/removed a session behind this notification —
				// the calendar needs to resync. Mirrors the web app's precedent
				// (`pwa/src/components/notifications/notification-bell.tsx`):
				// `CONFLICT` rows carry no session change of their own (they just
				// flag the user's own tasks against a session that already raised
				// its own CREATED/UPDATED elsewhere, and the actual fix-up action —
				// `rescheduleConflicts` in `api/notifications.ts` — already calls
				// `notifySessionsMutated()` itself), so skip invalidation here for
				// that case.
				if (notificationEventKind(n.eventName) !== "CONFLICT") {
					notifySessionsMutated();
				}

				// If the user denied or turned off notifications: inbox only, no toast or system notice.
				if (useUserStore.getState().user?.allowNotifications === false) return;

				// The native push for this same notification may have been
				// presented already — then this is a duplicate: inbox only.
				if (!claimNotification(n.id, "sse")) return;

				const cleanTitle = (n.title || "").replace(/^\[.*?\]\s*/, "").trim();
				const hasConflicts = notificationEventKind(n.eventName) === "CONFLICT" && (n.conflictSessionIds?.length ?? 0) > 0;

				const { router: currentRouter, toast: currentToast } = latestRef.current;
				// A sync moved plans on its own: one toast with Undo, no inbox detour.
				if (n.eventName.startsWith("sync_moved.")) {
					markNotificationSeen(n.sentAt);
					movedToast(currentToast, n.conflictSessionIds.length || 1);
					return;
				}
				const category = notificationCategory(n.eventName);
				const shouldToast = category === "LECTURE" || category === "EXAM" || category === "ASSIGNMENT" || n.eventName.startsWith("sync_conflict.");

				if (shouldToast)
					currentToast({
						title: cleanTitle,
						description: n.content,
						...notificationToastVisual(n.eventName, n.sessionType),
						duration: 8000,
						action: hasConflicts
							? {
									label: t("Reschedule"),
									onPress: () => {
										void rescheduleWithToast(n.id, currentToast).then(() => fetchNotifications("refresh"));
									},
								}
							: n.sessionId
								? {
										label: t("View on calendar"),
										onPress: () => viewSessionOnCalendar(n.sessionId!, currentRouter, currentToast, n.id, n.eventEndsAt ?? undefined),
									}
								: undefined,
					});

				// 2. System notification in Android notification shade / lock screen
				// Only while the app is open: a backgrounded app is already covered by
				// the server's native push, and posting this too showed it twice.
				markNotificationSeen(n.sentAt);
				if (Platform.OS !== "web" && AppState.currentState === "active") {
					const tone = pushToneFor(n.eventName);
					void Notifications.scheduleNotificationAsync({
						content: {
							title: cleanTitle,
							body: n.content,
							// The server push is suppressed when SSE wins, so the local copy
							// must carry the conflict "Reschedule" category itself.
							categoryIdentifier: pushCategoryFor(n.eventName) ?? undefined,
							data: {
								sessionId: n.sessionId,
								notificationId: n.id,
								eventName: n.eventName,
								source: LOCAL_NOTIFICATION_SOURCE,
							},
							sound: pushSoundFile(tone),
						},
						trigger: Platform.OS === "android" ? { channelId: pushChannelId(tone) } : null,
					}).catch(() => {});
				}
			},
			onError: (err) => {
				console.warn("[notifications-sse] Connection error:", err);
			},
			// On reconnect, refetch the inbox to catch up on the gap (no toasts).
			onOpen: () => {
				if (!streamOpenedRef.current) {
					streamOpenedRef.current = true;
					return;
				}
				void fetchNotifications("refresh");
				notifySessionsMutated();
			},
		});

		return () => {
			unsubscribe();
		};
	}, [userId, addNotification, fetchNotifications]);
}

// Per-user inbox: reset whenever the signed-in user changes.
useUserStore.subscribe((state, prev) => {
	if (state.user?.id !== prev.user?.id) {
		inboxRequestVersion++;
		useNotificationsStore.setState(INITIAL_NOTIFICATIONS_STATE);
	} else if (state.user && state.user.lang !== prev.user?.lang) {
		void useNotificationsStore.getState().fetchNotifications("refresh");
	}
});
