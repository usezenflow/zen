import { pushCategoryFor, pushSoundFile, pushToneFor } from "@/shared";
import * as Notifications from "expo-notifications";
import { useEffect } from "react";
import { AppState } from "react-native";
import { useUserStore } from "@/hooks/use-user-store";
import { markNotificationSeen } from "@/lib/background-notify";
import { noticeIdentifier } from "@/lib/background-notify-core";
import { NotificationsService } from "@/server/notifications/notifications.service";
import type { Notification } from "@/server/generated/prisma";

/** A row the on-device server raises while the app is in the background shows at once, as the push did; in the foreground the inbox toast shows it. */
export function useLocalNotifications(): void {
	useEffect(() => {
		const listener = (_event: string, payload: unknown) => {
			const n = payload as Notification;
			if (!n || typeof n !== "object" || !("eventName" in n) || AppState.currentState === "active") return;
			if (useUserStore.getState().user?.allowNotifications === false) return; // turned off: inbox only
			const tone = pushToneFor(n.eventName);
			void Notifications.scheduleNotificationAsync({
				identifier: noticeIdentifier(n.id),
				content: {
					title: n.title.replace(/^\[.*?\]\s*/, "").trim() || n.title,
					body: n.content,
					categoryIdentifier: pushCategoryFor(n.eventName) ?? undefined,
					data: { sessionId: n.sessionId, notificationId: n.id, eventName: n.eventName },
					sound: pushSoundFile(tone),
				},
				trigger: null,
			}).then(() => markNotificationSeen(n.sentAt.toISOString()), () => {});
		};
		NotificationsService.listeners.add(listener);
		return () => {
			NotificationsService.listeners.delete(listener);
		};
	}, []);
}
