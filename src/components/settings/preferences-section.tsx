import { DEFAULT_REMINDER_CHOICES, type DefaultReminderChoice } from "@/shared";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { updateBasicInfo } from "@/api/users";
import { Sliders } from "@/components/Icons";
import { OptionSheet, type OptionSheetHandle } from "@/components/settings/option-sheet";
import { DayHead, ListRow, Panel } from "@/components/ui/panel";
import { Switch } from "@/components/ui/switch";
import { isOptedOut, setOptOut } from "@/server/telemetry";
import { kvGet, kvSet } from "@/zen/lib/store";
import { useToast } from "@/components/ui/toast";
import { TypeBadge } from "@/components/ui/type-badge";
import { useLanguage } from "@/hooks/use-language";
import { useNotificationState } from "@/hooks/use-notification-toggle";
import { useUserStore } from "@/hooks/use-user-store";
import { t } from "@/lib/i18n";
import { filterTimezones, gmtOffset } from "@/lib/onboarding";
import { allTimezones, deviceTimezone, LANGUAGES, usePreferences } from "@/lib/preferences";
import { timezonePickerValue } from "@/lib/preferences-sync";
import { SPEECH_LANGS, setSpeechLang, useSpeechLang } from "@/lib/speech-lang";

const TZ_RESULT_LIMIT = 50;

/** Saves a preference patch, toasting when the save fails. */
function usePreferenceSave() {
	const { update } = usePreferences();
	const { toast } = useToast();
	return async (patch: Parameters<typeof update>[0]) => {
		if (!(await update(patch))) {
			toast({
				title: t("Couldn't save preference"),
				description: t("Try again in a moment."),
				variant: "destructive",
				icon: Sliders,
			});
		}
	};
}

/**
 * The timezone row and its sheet. Searchable, nearest-to-device-first
 * (same ordering as onboarding). With no query the pinned "Device" row leads;
 * the full list is capped, with a "refine your search" hint for the rest.
 */
function useTimezoneRow() {
	useLanguage();
	const { prefs } = usePreferences();
	const save = usePreferenceSave();
	const timezoneSheet = useRef<OptionSheetHandle>(null);

	const device = deviceTimezone();
	const tzSearch = useMemo(
		() => ({
			placeholder: t("Search"),
			results: (query: string) => {
				const hits = filterTimezones(allTimezones(), query, Infinity, device);
				const options = hits.slice(0, TZ_RESULT_LIMIT).map((z) => ({ value: z, label: z, detail: gmtOffset(z) }));
				if (query.trim()) return { options, total: hits.length };
				return {
					options: [
						{
							value: "device",
							label: t("Device ({zone})", { zone: device }),
							detail: gmtOffset(device),
						},
						...options,
					],
					total: hits.length + 1,
				};
			},
		}),
		[device, prefs.language],
	);
	const tzLabel = prefs.timezoneMode === "device" ? device : prefs.timezone;

	return {
		row: <ListRow lead={<TypeBadge kind="lec" size="mid" icon="later" />} title={t("Timezone")} sub={tzLabel} onPress={() => timezoneSheet.current?.open()} />,
		sheet: (
			<OptionSheet
				ref={timezoneSheet}
				title={t("Timezone")}
				options={[]}
				search={tzSearch}
				value={timezonePickerValue(prefs)}
				onSelect={(timezone) => save({ timezone })}
			/>
		),
	};
}

function reminderLabel(minutes: number): string {
	if (minutes === 0) return t("None");
	if (minutes === 60) return t("1 hour before");
	return t("{minutes} min before", { minutes });
}

const DEFAULT_ON = 10;

/** Nhắc: the morning brief follows the notification switch, the class reminder is the default reminder minutes. */
export function ReminderSection() {
	useLanguage();
	const { setEnabled, active } = useNotificationState();
	const { toast } = useToast();
	const reminderMinutes = useUserStore((s) => s.user?.defaultReminderMinutes ?? 30);
	const reminderSheet = useRef<OptionSheetHandle>(null);
	const reminderOptions = DEFAULT_REMINDER_CHOICES.map((value) => ({
		value,
		label: reminderLabel(value),
	}));

	async function saveReminder(defaultReminderMinutes: DefaultReminderChoice) {
		try {
			useUserStore.getState().updateUser(await updateBasicInfo({ defaultReminderMinutes }));
		} catch {
			toast({
				title: t("Couldn't save preference"),
				description: t("Try again in a moment."),
				variant: "destructive",
				icon: Sliders,
			});
		}
	}

	return (
		<>
			<DayHead name={t("Reminders")} />
			<Panel>
				<ListRow
					lead={<TypeBadge kind="study" size="mid" icon="sun" />}
					title={t("Notifications")}
					sub={t("Summary before your first task")}
					right={<Switch accessibilityLabel={t("Notifications")} checked={active} onCheckedChange={(on) => void setEnabled(on)} />}
				/>
				<ListRow
					lead={<TypeBadge kind="hol" size="mid" icon="bell" />}
					title={t("Before each task")}
					sub={reminderMinutes ? t("{minutes} minutes before", { minutes: reminderMinutes }) : t("None")}
					onPress={() => reminderSheet.current?.open()}
					right={
						<Switch accessibilityLabel={t("Before each task")} checked={reminderMinutes > 0} onCheckedChange={(on) => void saveReminder(on ? DEFAULT_ON : 0)} />
					}
				/>
			</Panel>
			<OptionSheet
				ref={reminderSheet}
				title={t("Reminder")}
				options={reminderOptions}
				value={reminderMinutes as DefaultReminderChoice}
				onSelect={(minutes) => void saveReminder(minutes)}
			/>
		</>
	);
}

/** Ứng dụng: the app version first, then language, voice language and timezone. */
const statsKv = { get: kvGet, set: kvSet };

/** Anonymous usage (server/telemetry.ts): counts and times, never a title or a note. On unless turned off. */
function ShareUsageRow() {
	const [on, setOn] = useState<boolean | null>(null);
	useEffect(() => {
		void isOptedOut(statsKv).then((off) => setOn(!off)).catch(() => setOn(true));
	}, []);
	return (
		<ListRow
			lead={<TypeBadge kind="dnd" size="mid" icon="dnd" />}
			title={t("Share anonymous usage")}
			sub={t("Counts and times only, never what you write")}
			right={
				<Switch
					accessibilityLabel={t("Share anonymous usage")}
					checked={on !== false}
					onCheckedChange={(next) => {
						setOn(next);
						void setOptOut(statsKv, !next);
					}}
				/>
			}
		/>
	);
}

export function AppSection({ version }: { version: ReactNode }) {
	useLanguage();
	const { prefs } = usePreferences();
	const save = usePreferenceSave();
	const languageSheet = useRef<OptionSheetHandle>(null);
	const speechLang = useSpeechLang();
	const speechSheet = useRef<OptionSheetHandle>(null);
	const timezone = useTimezoneRow();

	return (
		<>
			<DayHead name={t("App")} />
			<Panel>
				{version}
				<ListRow
					lead={<TypeBadge kind="task" size="mid" icon="circle" />}
					title={t("Language")}
					sub={LANGUAGES.find((l) => l.value === prefs.language)?.label ?? ""}
					onPress={() => languageSheet.current?.open()}
				/>
				<ListRow
					lead={<TypeBadge kind="study" size="mid" icon="mic" />}
					title={t("Voice language")}
					sub={SPEECH_LANGS.find((l) => l.value === speechLang)?.label ?? ""}
					onPress={() => speechSheet.current?.open()}
				/>
				{timezone.row}
				<ShareUsageRow />
			</Panel>
			{timezone.sheet}
			<OptionSheet ref={languageSheet} title={t("Language")} options={LANGUAGES} value={prefs.language} onSelect={(language) => save({ language })} />
			<OptionSheet ref={speechSheet} title={t("Voice language")} options={SPEECH_LANGS} value={speechLang} onSelect={setSpeechLang} />
		</>
	);
}
