import { DEFAULT_REMINDER_CHOICES, type DefaultReminderChoice } from "@/shared";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import Animated from "react-native-reanimated";
import { updateBasicInfo } from "@/api/users";
import { Sliders, UiIcon } from "@/components/Icons";
import { OptionSheet, type OptionSheetHandle } from "@/components/settings/option-sheet";
import { T } from "@/components/home/t";
import { SwitchRow } from "@/components/settings/switch-row";
import { useWanted } from "@/components/settings/use-wanted";
import { DayHead, ListRow, Panel } from "@/components/ui/panel";
import { Switch } from "@/components/ui/switch";
import { isOptedOut, setOptOut } from "@/server/telemetry";
import { kvGet, kvSet } from "@/zen/lib/store";
import { useToast } from "@/components/ui/toast";
import { TypeBadge } from "@/components/ui/type-badge";
import { useLanguage } from "@/hooks/use-language";
import { useNotificationState } from "@/hooks/use-notification-toggle";
import { useUserStore } from "@/hooks/use-user-store";
import { minsText } from "@/lib/home/edit";
import { t } from "@/lib/i18n";
import { APPEAR, LEAVE } from "@/lib/motion";
import { filterTimezones, gmtOffset } from "@/lib/onboarding";
import { token } from "@/lib/palette/theme";
import { allTimezones, deviceTimezone, LANGUAGES, type Preferences, usePreferences } from "@/lib/preferences";
import { timezonePickerValue } from "@/lib/preferences-sync";
import { SPEECH_LANGS, setSpeechLang, useSpeechLang } from "@/lib/speech-lang";
import { useColorScheme } from "@/lib/useColorScheme";

const TZ_RESULT_LIMIT = 50;

/** "Asia/Ho Chi Minh": the zone id without its underscores. */
const zoneName = (zone: string) => zone.replaceAll("_", " ");

/** The muted chevron on a row that opens a sheet. */
function Chevron() {
	const dark = useColorScheme().isDarkColorScheme;
	return <UiIcon name="right" size={24} color={token(dark, "mutedForeground")} />;
}

/** Saves a preference patch, toasting when the save fails. */
function usePreferenceSave(update: ReturnType<typeof usePreferences>["update"]) {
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
function useTimezoneRow(prefs: Preferences, save: ReturnType<typeof usePreferenceSave>) {
	useLanguage();
	const timezoneSheet = useRef<OptionSheetHandle>(null);

	const device = deviceTimezone();
	const tzSearch = useMemo(() => {
		// Ordering reads the offset of every zone, so it is done once, when the sheet first lists them.
		let ordered: string[] | undefined;
		return {
			placeholder: t("Search"),
			results: (query: string) => {
				ordered ??= [device, ...filterTimezones(allTimezones(), "", Infinity, device)];
				const hits = query.trim() ? filterTimezones(ordered, query, Infinity) : ordered.slice(1);
				const options = hits.slice(0, TZ_RESULT_LIMIT).map((z) => ({ value: z, label: zoneName(z), detail: gmtOffset(z) }));
				if (query.trim()) return { options, total: hits.length };
				return {
					options: [
						{
							value: "device",
							label: t("Device ({zone})", { zone: zoneName(device) }),
							detail: gmtOffset(device),
						},
						...options,
					],
					total: hits.length + 1,
				};
			},
		};
	}, [device, prefs.language]);
	const tzLabel = prefs.timezoneMode === "device" ? device : prefs.timezone;

	return {
		row: <ListRow lead={<TypeBadge kind="plain" size="mid" icon="globe" />} title={t("Timezone")} sub={zoneName(tzLabel)} onPress={() => timezoneSheet.current?.open()} right={<Chevron />} />,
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
	const [notify, wantNotify] = useWanted(active);
	const [reminderMinutes, wantReminder] = useWanted<number>(useUserStore((s) => s.user?.defaultReminderMinutes ?? 30));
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

	const setReminder = (minutes: DefaultReminderChoice) => wantReminder(minutes, () => saveReminder(minutes));

	return (
		<>
			<DayHead name={t("Reminders")} />
			<Panel>
				<ListRow
					lead={<TypeBadge kind="plain" size="mid" icon="bell" />}
					title={t("Notifications")}
					sub={t("Summary before your first task")}
					right={<Switch accessibilityLabel={t("Notifications")} checked={notify} onCheckedChange={(on) => wantNotify(on, () => setEnabled(on))} />}
				/>
				<SwitchRow
					lead={<TypeBadge kind="plain" size="mid" icon="later" />}
					title={t("Before each task")}
					label={reminderMinutes ? `${t("Before each task")}, ${minsText(reminderMinutes)}` : undefined}
					sub={
						reminderMinutes ? (
							<Animated.View entering={APPEAR} exiting={LEAVE}>
								<T v="meta">{minsText(reminderMinutes)}</T>
							</Animated.View>
						) : undefined
					}
					onPress={() => reminderSheet.current?.open()}
					checked={reminderMinutes > 0}
					onCheckedChange={(on) => setReminder(on ? DEFAULT_ON : 0)}
				/>
			</Panel>
			<OptionSheet
				ref={reminderSheet}
				title={t("Reminder")}
				options={reminderOptions}
				value={reminderMinutes as DefaultReminderChoice}
				onSelect={setReminder}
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
			lead={<TypeBadge kind="plain" size="mid" icon="up" />}
			title={t("Share anonymous stats")}
			sub={t("Only counts and times, never what you type")}
			right={
				// Nothing until read, so it never flips by itself.
				on === null ? null : <Switch
					accessibilityLabel={t("Share anonymous stats")}
					checked={on}
					onCheckedChange={(next) => {
						setOn(next);
						setOptOut(statsKv, !next).catch(() => setOn(!next));
					}}
				/>
			}
		/>
	);
}

export function AppSection({ version }: { version: ReactNode }) {
	useLanguage();
	// One instance: a second would not see this one's edit until it was saved.
	const { prefs, update } = usePreferences();
	const save = usePreferenceSave(update);
	const languageSheet = useRef<OptionSheetHandle>(null);
	const speechLang = useSpeechLang();
	const speechSheet = useRef<OptionSheetHandle>(null);
	const timezone = useTimezoneRow(prefs, save);

	return (
		<>
			<DayHead name={t("App")} />
			<Panel>
				{version}
				<ListRow
					lead={<TypeBadge kind="plain" size="mid" icon="letters" />}
					title={t("Language")}
					sub={LANGUAGES.find((l) => l.value === prefs.language)?.label ?? ""}
					onPress={() => languageSheet.current?.open()}
						right={<Chevron />}
				/>
				<ListRow
					lead={<TypeBadge kind="plain" size="mid" icon="mic" />}
					title={t("Voice language")}
					sub={SPEECH_LANGS.find((l) => l.value === speechLang)?.label ?? ""}
					onPress={() => speechSheet.current?.open()}
						right={<Chevron />}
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
