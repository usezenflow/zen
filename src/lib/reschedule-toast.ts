import type { useRouter } from "expo-router";
import { listNotifications, rescheduleConflicts } from "@/api/notifications";
import { getSessionDetails } from "@/api/tasks";
import { t } from "./i18n";
import { goToCalendar } from "./nav";
import type { ToastFn } from "./task-toasts";
import { UNDO_WINDOW_MS } from "./undo";

/** Toast for plans the app moved on its own. */
export function movedToast(toast: ToastFn, count: number): void {
	toast({
		title: t("Moved {count} tasks", { count }),
		variant: "success",
		icon: "calendar-check",
		duration: UNDO_WINDOW_MS,
	});
}

/** A sync moved plans: open the calendar on the first moved day and offer Undo. */
export async function openMovedDay(router: ReturnType<typeof useRouter>, toast: ToastFn, data: { notificationId?: string }): Promise<void> {
	const ids = await listNotifications({ limit: 50 })
		.then((r) => r.notifications.find((n) => n.id === data.notificationId)?.conflictSessionIds ?? [])
		.catch(() => []);
	const first = ids[0] ? await getSessionDetails(ids[0]).catch(() => null) : null;
	goToCalendar(router, first?.scheduledStartTime ? { date: first.scheduledStartTime, flash: first.id } : undefined);
	movedToast(toast, ids.length || 1);
}

/**
 * "Reschedule" on a sync-conflict notification: re-places the clashing tasks,
 * toasts the outcome, never throws. Returns true when the call went through.
 */
export async function rescheduleWithToast(notificationId: string, toast: ToastFn): Promise<boolean> {
	try {
		const res = await rescheduleConflicts(notificationId);
		const ok = res.rescheduled.length;
		const failed = res.failedSessionIds.length;
		if (!failed) {
			movedToast(toast, ok);
			return true;
		}
		toast({
			title: failed ? t("Moved {ok}, {failed} left", { ok, failed }) : t("Moved {count} tasks", { count: ok }),
			variant: failed ? "warning" : "success",
			icon: failed ? "calendar-clock" : "calendar-check",
		});
		return true;
	} catch {
		toast({
			title: t("Move failed"),
			variant: "destructive",
			icon: "calendar-x",
		});
		return false;
	}
}
