import { type Href, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { T } from "@/components/home/t";
import type { IconComponent } from "@/components/Icons";
import { Bell, ChevronLeft, Search, Settings } from "@/components/Icons";
import { Glass } from "@/components/ui/glass";
import { GlassButton } from "@/components/ui/glass-button";
import { useLanguage } from "@/hooks/use-language";
import { useNotificationsStore } from "@/hooks/use-notifications";
import { t } from "@/lib/i18n";
import { navigateOnce } from "@/lib/nav";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

const ROUND = 56;

export type TopBarTab = "search" | "bell" | "settings";

/** Title on the left; search, inbox and settings in one glass capsule on the right (mockups/ui.js `top`). */
export function TopBar({
	title,
	onTitle,
	active,
	end,
}: {
	title: string;
	/** Makes the title a button. */
	onTitle?: () => void;
	/** The screen the bar is on, drawn on a button fill. */
	active?: TopBarTab;
	/** Extra button inside the capsule, before search. */
	end?: ReactNode;
}) {
	useLanguage();
	const router = useRouter();
	const { isDarkColorScheme: dark } = useColorScheme();
	const unread = useNotificationsStore((s) => s.unreadCount);
	const ink = token(dark, "foreground");
	const go = (to: string) => navigateOnce(() => router.navigate(to as Href));

	const titleText = (
		// A long weekday on a narrow phone may step down to t2, never below it.
		<T v="t1" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={24 / 34} maxFontSizeMultiplier={1.4}>
			{title}
		</T>
	);
	const tabs: { id: TopBarTab; testID: string; label: string; Icon: IconComponent; to: string }[] = [
		{ id: "search", testID: "calendar-search", label: t("Find"), Icon: Search, to: "/(app)/search" },
		{ id: "bell", testID: "notification-bell", label: unread > 0 ? `${t("Notifications")}, ${unread}` : t("Notifications"), Icon: Bell, to: "/notifications" },
		{ id: "settings", testID: "calendar-settings", label: t("Settings"), Icon: Settings, to: "/(app)/settings" },
	];

	return (
		<View className="min-h-[60px] flex-row items-center justify-between gap-3">
			<View className="min-w-0 flex-1 justify-center" style={{ minHeight: 48 }}>
				{onTitle ? (
					<Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onTitle} className="active:opacity-70" style={{ minHeight: 48, justifyContent: "center" }}>
						{titleText}
					</Pressable>
				) : (
					titleText
				)}
			</View>
			<Glass radius={999} clear style={{ padding: 4, flexDirection: "row", flexShrink: 0 }}>
				{end}
				{tabs.map(({ id, testID, label, Icon, to }) => (
					<Pressable
						key={id}
						testID={testID}
						accessibilityRole="button"
						accessibilityLabel={label}
						accessibilityState={{ selected: active === id }}
						onPress={() => active !== id && go(to)}
						className="active:opacity-70"
						style={{
							width: 48,
							height: 48,
							borderRadius: 24,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: active === id ? token(dark, "btn") : "transparent",
						}}
					>
						<Icon size={24} color={ink} />
						{id === "bell" && unread > 0 ? (
							<View
								pointerEvents="none"
								style={{
									position: "absolute",
									top: 9,
									right: 9,
									width: 13,
									height: 13,
									borderRadius: 7,
									backgroundColor: token(dark, "background"),
									alignItems: "center",
									justifyContent: "center",
								}}
							>
								<View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: token(dark, "kindExamInk") }} />
							</View>
						) : null}
					</Pressable>
				))}
			</Glass>
		</View>
	);
}

/** Round back control, the title centred, an optional end control (mockups/ui.js `backTop`). */
export function BackHeader({
	title,
	backLabel,
	onBack,
	end,
}: {
	title: string;
	/** Read aloud for the back control. */
	backLabel: string;
	onBack: () => void;
	end?: ReactNode;
}) {
	return (
		<View className="min-h-[60px] flex-row items-center justify-between gap-3">
			<GlassButton accessibilityLabel={backLabel} icon={ChevronLeft} onPress={onBack} />
			<T v="t2" accessibilityRole="header" numberOfLines={2} maxFontSizeMultiplier={1.4} className="min-w-0 flex-1 text-center">
				{title}
			</T>
			{end ?? <View style={{ width: ROUND, height: ROUND }} />}
		</View>
	);
}
