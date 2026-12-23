import { pushCategoryFor, pushSoundFile, pushToneFor } from "@/shared";
import * as BackgroundTask from "expo-background-task";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import { listNotifications } from "@/api/notifications";
import { listSessions } from "@/api/tasks";
import { restoreSessionCookie } from "@/lib/api-client";
import { latestInstant, noticeIdentifier, unseenNotifications } from "@/lib/background-notify-core";
import { scheduleDailyLoop } from "@/lib/daily-loop";
import { debugLog } from "@/lib/debug-log";

/**
 * iOS without APNs (a free Apple ID, e.g. SideStore, cannot carry the push
 * entitlement): poll the inbox in the background and post local notifications.
 * Best effort. iOS runs the task when it chooses, at most every 30 minutes.
 */
// No push server: every platform polls the on-device inbox and shows what is new as a local notification.
export const usesLocalPoll = true;

const TASK = "zenflow-notify-poll";
const SEEN_KEY = "zenflow.notify.seen";

// The poll runs while the phone is locked too, where the default keychain class cannot be read.
const LOCKED_OK = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

// One at a time: a burst of rows reading the same baseline could end on an older one, and the poll would post again.
let marking: Promise<unknown> = Promise.resolve();
function updateSeen(next: (prev: string | null) => string): Promise<void> {
	const run = marking.then(async () => SecureStore.setItemAsync(SEEN_KEY, next(await SecureStore.getItemAsync(SEEN_KEY)), LOCKED_OK));
	marking = run.catch(() => {});
	return run;
}
const markSeen = (sentAt: string) => updateSeen((prev) => latestInstant(sentAt, prev));

/** Foreground paths that already presented a row call this so the poll skips it. */
export function markNotificationSeen(sentAt: string): void {
	if (usesLocalPoll) void markSeen(sentAt).catch(() => {});
}

if (usesLocalPoll) {
	TaskManager.defineTask(TASK, async () => {
		try {
			await restoreSessionCookie();
			const { notifications } = await listNotifications({ limit: 50 });
			const since = await SecureStore.getItemAsync(SEEN_KEY);
			for (const n of unseenNotifications(notifications, since)) {
				const tone = pushToneFor(n.eventName);
				await Notifications.scheduleNotificationAsync({
					identifier: noticeIdentifier(n.id),
					content: {
						title: n.title.replace(/^\[.*?\]\s*/, "").trim() || n.title,
						body: n.content,
						categoryIdentifier: pushCategoryFor(n.eventName) ?? undefined,
						data: {
							sessionId: n.sessionId,
							notificationId: n.id,
							eventName: n.eventName,
						},
						sound: pushSoundFile(tone),
					},
					trigger: null,
				});
				await markSeen(n.sentAt); // per row: the OS can kill the run at any point
			}
			if (notifications[0]) await markSeen(notifications[0].sentAt);
			const now = new Date();
			const { sessions } = await listSessions(now, new Date(now.getTime() + 86_400_000));
			await scheduleDailyLoop(sessions, now, new Date(now.getTime() + 86_400_000));
			return BackgroundTask.BackgroundTaskResult.Success;
		} catch (err) {
			debugLog("push", `poll failed: ${String(err)}`);
			return BackgroundTask.BackgroundTaskResult.Failed;
		}
	});
}

/** Registers the background poll once; the first run sets the "seen" baseline. */
export async function startLocalPoll(): Promise<void> {
	try {
		// Written back each time: a baseline an older build saved moves to the class above.
		await updateSeen((prev) => prev ?? new Date().toISOString());
		if (await TaskManager.isTaskRegisteredAsync(TASK)) return;
		await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 30 });
	} catch (err) {
		debugLog("push", `poll start failed: ${String(err)}`);
	}
}

/** Unregisters the background poll. */
export async function stopLocalPoll(): Promise<void> {
	try {
		if (await TaskManager.isTaskRegisteredAsync(TASK)) {
			await BackgroundTask.unregisterTaskAsync(TASK);
		}
	} catch (err) {
		debugLog("push", `poll stop failed: ${String(err)}`);
	}
}
