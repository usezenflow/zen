import { CalendarDays } from "@/components/Icons";
import { shortAgo } from "@/components/settings/dlu-account-status";
import { ListRow } from "@/components/ui/panel";
import { Switch } from "@/components/ui/switch";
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
		<ListRow
			lead={<TypeBadge kind="study" size="mid" icon="later" />}
			title={t("Show in my calendar app")}
			sub={!state.enabled ? t("Zenflow events appear in your phone's calendar.") : syncing ? t("Syncing…") : lastSyncLabel(state.syncedAt)}
			onPress={state.enabled && !syncing ? () => void syncNow(true) : undefined}
			right={
				<Switch
					accessibilityLabel={t("Show in my calendar app")}
					testID="device-calendar.toggle"
					checked={state.enabled}
					onCheckedChange={(on) => void toggle(on)}
				/>
			}
		/>
	);
}
