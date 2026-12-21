import type { Session } from "@/shared";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { useUserStore } from "@/hooks/use-user-store";
import { type LoopPlan, planCheckIn, planDailyLoop, planReminders } from "@/lib/daily-loop-core";
import { t } from "@/lib/i18n";
import { readPermission, requestPermission } from "@/lib/push";
import { readCachedSessionUser } from "@/lib/session";

const PREFIX = "zenflow-daily-";

const brief = (p: LoopPlan): Notifications.NotificationContentInput => ({
	title: t("{n} on your calendar today", { n: p.n }),
	body: t("First at {time}, {title}.", { time: p.time, title: p.first }),
});

// iOS does not report a scheduled date back, so each identifier ends with its fire time in ms.
const fireAt = (identifier: string) => Number(identifier.slice(identifier.lastIndexOf("-") + 1));

/**
 * Replace the local daily notifications due before `until` with the ones for `sessions`: the
 * morning brief, session reminders and the evening check-in. Later ones stay, so a short window
 * (background poll) does not wipe a longer one (calendar month). Reminders and the check-in
 * are skipped when the user syncs to the phone calendar. Best effort.
 */
export async function scheduleDailyLoop(sessions: Session[], now: Date, until: Date): Promise<void> {
	if (Platform.OS === "web") return;
	try {
		const user = useUserStore.getState().user ?? (await readCachedSessionUser());
		for (const n of await Notifications.getAllScheduledNotificationsAsync()) {
			// Identifiers without a time (older builds) are cancelled too.
			if (n.identifier.startsWith(PREFIX) && !(fireAt(n.identifier) >= until.getTime())) {
				await Notifications.cancelScheduledNotificationAsync(n.identifier);
			}
		}
		const wanted: { identifier: string; at: Date; content: Notifications.NotificationContentInput }[] = planDailyLoop(sessions, now).map((p) => ({
			identifier: `${PREFIX}brief-${p.at.getTime()}`,
			at: p.at,
			content: brief(p),
		}));
		if (user && user.calendarTarget !== "DEVICE") {
			for (const r of planReminders(sessions, now, user.defaultReminderMinutes)) {
				wanted.push({
					identifier: `${PREFIX}remind-${r.sessionId}-${r.at.getTime()}`,
					at: r.at,
					content: { title: r.title, body: t("Start at {time}.", { time: r.time }), data: { sessionId: r.sessionId } },
				});
			}
			const check = planCheckIn(sessions, now);
			if (check) {
				wanted.push({
					identifier: `${PREFIX}check-in-${check.at.getTime()}`,
					at: check.at,
					content: { title: t("{n} tasks to tick off", { n: check.n }), body: t("Mark what you did."), data: { checkIn: true } },
				});
			}
		}
		if (!wanted.length) return;
		// Ask once, the way the push store does; a background run cannot show the prompt, so it simply stays denied.
		if (user?.allowNotifications && (await readPermission()) === "undetermined") await requestPermission();
		if ((await readPermission()) !== "granted") return;
		for (const w of wanted) {
			await Notifications.scheduleNotificationAsync({
				identifier: w.identifier,
				content: w.content,
				trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: w.at },
			});
		}
	} catch {}
}
