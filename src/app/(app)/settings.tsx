import { type Href, useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { listIntegrations } from "@/api/integrations";
import { RefreshCw, UiIcon } from "@/components/Icons";
import { OfflineIndicator } from "@/components/offline-indicator";
import { DeviceCalendarRow } from "@/components/settings/device-calendar-section";
import { DluAccountsSection } from "@/components/settings/dlu-accounts-section";
import { AppSection, ReminderSection } from "@/components/settings/preferences-section";
import { ProfileRow } from "@/components/settings/profile-row";
import { SettingsSkeleton } from "@/components/settings/settings-skeleton";
import { ThemeSegment } from "@/components/settings/theme-segment";
import { DayHead, ListRow, Panel } from "@/components/ui/panel";
import { useToast } from "@/components/ui/toast";
import { BackHeader } from "@/components/ui/top-bar";
import { TypeBadge } from "@/components/ui/type-badge";
import { offerUpdate } from "@/components/update-prompt";
import { useAfterPaint } from "@/hooks/use-after-paint";
import { useIntegrationStore } from "@/hooks/use-integration-store";
import { useLanguage } from "@/hooks/use-language";
import { useOffline } from "@/hooks/use-offline";
import { useUserStore } from "@/hooks/use-user-store";
import { checkUpdate, installedLabel } from "@/lib/app-update";
import { deviceCalendarSupported } from "@/lib/device-calendar/supported";
import { t } from "@/lib/i18n";
import { loadIntegrationCache, saveIntegrationCache } from "@/lib/integration-cache";
import { APPEAR, LEAVE, REFLOW } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** Settings, pushed from the home bar (mockups/settings.html): accounts, reminders, look and app. */
export default function SettingsScreen() {
	const offline = useOffline();
	useLanguage();
	const router = useRouter();
	const { toast } = useToast();
	const user = useUserStore((s) => s.user);
	const setIntegrations = useIntegrationStore((s) => s.setIntegrations);
	const setLoading = useIntegrationStore((s) => s.setLoading);
	const portal = useIntegrationStore((s) => s.integrations.some((i) => i.provider === "PORTAL" && i.connected));
	const [checking, setChecking] = useState(false);
	const scrollRef = useRef<{
		scrollTo: (o: { y: number; animated: boolean }) => void;
	}>(null);
	const dluY = useRef(0);
	// `?focus=dlu` (the calendar's "Import my timetable") lands on the LMS and portal section.
	const { focus } = useLocalSearchParams<{ focus?: string }>();

	// Settings stays mounted between visits, so the layout scroll below only covers the first one.
	useEffect(() => {
		if (focus !== "dlu" || dluY.current === 0) return;
		scrollRef.current?.scrollTo({ y: dluY.current, animated: true });
	}, [focus]);

	// On each visit: an account may have been connected from Home, or started failing.
	useFocusEffect(useCallback(() => {
		let mounted = true;
		const userId = user?.id;
		listIntegrations()
			.then((integrations) => {
				if (mounted) setIntegrations(integrations);
				if (userId) void saveIntegrationCache(userId, integrations);
			})
			.catch(async () => {
				// Offline: show the last status we saw instead of "Not connected".
				const saved = userId ? await loadIntegrationCache(userId) : null;
				if (mounted && saved) setIntegrations(saved);
			})
			.finally(() => {
				if (mounted) setLoading(false);
			});
		return () => {
			mounted = false;
		};
	}, [setIntegrations, setLoading, user?.id]));

	async function checkForUpdate() {
		setChecking(true);
		const found = await checkUpdate().catch(() => undefined);
		setChecking(false);
		if (found) offerUpdate(found);
		else if (found === undefined) toast({ title: t("Couldn't check for updates"), description: t("Try again."), variant: "destructive" });
		else toast(t("You're up to date"), "success", { icon: RefreshCw });
	}

	const insets = useSafeAreaInsets();
	const muted = token(useColorScheme().isDarkColorScheme, "mutedForeground");
	// Profile and Appearance paint at once; the heavier sections follow.
	const painted = useAfterPaint();

	return (
		<View className="flex-1">
			<ScrollView
				ref={scrollRef as never}
				// The sheets sit inside this one: without it the first tap on their button only closes the keyboard.
				keyboardShouldPersistTaps="handled"
				className="flex-1"
				contentContainerStyle={{ paddingTop: insets.top + 4, paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}
			>
				<BackHeader title={t("Settings")} backLabel={t("Back")} onBack={() => (router.canGoBack() ? router.back() : router.replace("/(app)" as Href))} />
				<OfflineIndicator dayKey="settings" glyph={false} />

				<View className="mt-3">{user ? <ProfileRow user={user} /> : null}</View>

				{!painted ? (
					<SettingsSkeleton />
				) : (
					<Animated.View
						entering={APPEAR}
						onLayout={(e) => {
							const first = dluY.current === 0;
							dluY.current = e.nativeEvent.layout.y;
							if (first && focus === "dlu") scrollRef.current?.scrollTo({ y: dluY.current, animated: true });
						}}
					>
						<DluAccountsSection extra={deviceCalendarSupported() ? <DeviceCalendarRow /> : undefined} />
						{portal ? (
							<Animated.View entering={APPEAR} exiting={LEAVE} layout={REFLOW}>
								<DayHead name={t("Studies")} />
								<Panel>
									<ListRow lead={<TypeBadge kind="study" size="mid" icon="chart" />} title={t("Marks")} onPress={() => router.push("/marks" as Href)} right={<UiIcon name="right" size={24} color={muted} />} />
									<ListRow lead={<TypeBadge kind="task" size="mid" icon="card" />} title={t("Fees")} onPress={() => router.push("/fees" as Href)} right={<UiIcon name="right" size={24} color={muted} />} />
								</Panel>
							</Animated.View>
						) : null}
						<Animated.View layout={REFLOW}>
							<ReminderSection />
						</Animated.View>
					</Animated.View>
				)}

				<Animated.View layout={REFLOW}>
					<DayHead name={t("Appearance")} />
					<ThemeSegment />
				</Animated.View>

				{painted ? (
					<Animated.View entering={APPEAR} layout={REFLOW}>
						<AppSection
							version={
								<ListRow
									lead={<TypeBadge kind="task" size="mid" icon="down2" />}
									title={t("Version")}
									sub={checking ? t("Checking for updates") : installedLabel()}
									onPress={checking ? undefined : () => void checkForUpdate()}
								/>
							}
						/>
					</Animated.View>
				) : null}

			</ScrollView>
		</View>
	);
}
