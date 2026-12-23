import { CalendarDays } from "@/components/Icons";
import { shortAgo } from "@/components/settings/dlu-account-status";
import { SwitchRow } from "@/components/settings/switch-row";
import { useWanted } from "@/components/settings/use-wanted";
import { useToast } from "@/components/ui/toast";
import { TypeBadge } from "@/components/ui/type-badge";
import { useDeviceCalendar } from "@/hooks/use-device-calendar";
import { useLanguage } from "@/hooks/use-language";
import { deviceCalendarSupported } from "@/lib/device-calendar/supported";
import { t } from "@/lib/i18n";

function lastSyncLabel(syncedAt: number | null): string {
	if (!syncedAt) return t("Not synced yet");
	return t("Synced {time}", { time: shortAgo(new Date(syncedAt).toISOString()) });
}

/** Phone calendar row: writes the schedule into a Zenflow calendar in the phone's own calendar app. Tap the row to sync now. */
export function DeviceCalendarRow() {
	useLanguage();
	const { toast } = useToast();
	const state = useDeviceCalendar((s) => s.state);
	const syncing = useDeviceCalendar((s) => s.syncing);
	const [on, want] = useWanted(state.enabled);
	const { enable, disable, syncNow } = useDeviceCalendar.getState();

	if (!deviceCalendarSupported()) return null;

	async function toggle(on: boolean) {
		if (!on) return disable();
		const result = await enable();
		if (result === "ok") return;
		const failure = {
			denied: [t("Calendar access is off"), t("Allow it in your phone's settings to use this.")],
			failed: [t("Couldn't turn this on"), t("Try again in a moment.")],
		}[result];
		toast({ title: failure[0], description: failure[1], variant: "destructive", icon: CalendarDays });
	}

	return (
		<SwitchRow
			lead={<TypeBadge kind="study" size="mid" icon="week" />}
			title={t("Show in my calendar app")}
			sub={!on ? undefined : syncing || !state.enabled ? t("Syncing…") : lastSyncLabel(state.syncedAt)}
			onPress={on && state.enabled && !syncing ? () => void syncNow(true) : undefined}
			switchTestID="device-calendar.toggle"
			checked={on}
			onCheckedChange={(next) => want(next, () => toggle(next))}
		/>
	);
}
