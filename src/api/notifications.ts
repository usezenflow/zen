import {
	type NotificationDto,
	type NotificationsListResponse,
	PROFILE_STREAM_EVENT,
	type ProfileStreamData,
	type RescheduleConflictsResponse,
	SYNC_STEP_STREAM_EVENT,
	type SyncStep,
	type SyncStepStreamData,
} from "@/shared";
import { notifySessionsMutated } from "@/lib/session-cache";
import { api } from "./base";

/**
 * One page of the ingestion inbox — unread first, then newest first.
 * `unreadCount` counts the whole inbox (it drives the bell badge).
 */
export async function listNotifications(params: { limit?: number; offset?: number } = {}): Promise<NotificationsListResponse> {
	const { data } = await api.get("/notifications", { params });
	return data.data;
}

/** Stamp `readAt`. Idempotent; keeps the first instant. */
export async function markNotificationRead(id: string): Promise<NotificationDto> {
	const { data } = await api.patch(`/notifications/${id}/read`);
	return data.data;
}

/** Stamp `actionTakenAt` — acting on a notification is not the same as seeing it. */
export async function markNotificationActionTaken(id: string): Promise<NotificationDto> {
	const { data } = await api.patch(`/notifications/${id}/action-taken`);
	return data.data;
}

/** Dismiss (hard-delete) one notification — the swipe-to-dismiss action. */
export async function dismissNotification(id: string): Promise<{ id: string }> {
	const { data } = await api.delete(`/notifications/${id}`);
	return data.data;
}

/** Callbacks for the SSE inbox stream. */
export interface NotificationStreamOptions {
	onNotification: (notification: NotificationDto) => void;
	onError?: (error: unknown) => void;
	onOpen?: () => void;
	/** The server read the student's name from the portal. */
	onProfile?: (data: ProfileStreamData) => void;
	/** One step of a manual sync finished. */
	onSyncStep?: (data: SyncStepStreamData) => void;
}

const SYNC_STEPS: readonly SyncStep[] = ["courses", "timetable", "exams", "review"];

/**
 * Listens to the on-device inbox, which replaces the server's SSE stream: each raised notification, the portal
 * profile and each campus sync step. Returns the unsubscribe callback.
 */
export function subscribeNotificationsStream(options: NotificationStreamOptions): () => void {
	const { NotificationsService, toNotificationDto } = require("@/server/notifications/notifications.service");
	const { localizeNotification } = require("@/server/notifications/localize-notification");
	const { useUserStore } = require("@/hooks/use-user-store");
	const listener = (event: string, payload: any) => {
		if (event === PROFILE_STREAM_EVENT) options.onProfile?.({ name: payload.name });
		else if (event === SYNC_STEP_STREAM_EVENT) {
			if (SYNC_STEPS.includes(payload?.step)) options.onSyncStep?.({ step: payload.step, ok: !!payload.ok });
		} else if (payload && typeof payload === "object" && "id" in payload) {
			const lang = useUserStore.getState().user?.lang === "en" ? "EN_US" : "VI_VN";
			options.onNotification(toNotificationDto(localizeNotification(payload, lang)));
		}
	};
	NotificationsService.listeners.add(listener);
	queueMicrotask(() => options.onOpen?.());
	return () => NotificationsService.listeners.delete(listener);
}

/** Re-place every session listed in a conflict notification's `conflictSessionIds`. */
export async function rescheduleConflicts(id: string): Promise<RescheduleConflictsResponse> {
	const { data } = await api.post(`/notifications/${id}/reschedule-conflicts`);
	notifySessionsMutated();
	return data.data;
}
