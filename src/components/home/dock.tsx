import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "@/components/home/t";
import { UiIcon } from "@/components/Icons";
import { Glass } from "@/components/ui/glass";
import { t } from "@/lib/i18n";
import { APPEAR, LEAVE } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** Bottom of the bar: 26, or clear of Android's three-button navigation. */
function useDockBottom() {
	const { bottom } = useSafeAreaInsets();
	return Platform.OS === "android" ? Math.max(26, bottom + 8) : 26;
}

type Mode = "scan" | "type" | "voice";

/** Camera, the line and the mic in one bar, over a fade (mockups/ui.js `dock`). Each opens capture in its mode. */
export function Dock({ onOpen }: { onOpen: (mode: Mode) => void }) {
	const dark = useColorScheme().isDarkColorScheme;
	const page = token(dark, "background");
	const bottom = useDockBottom();
	const go = (mode: Mode) => () => {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
		onOpen(mode);
	};
	return (
		<View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 104 + bottom }}>
			<LinearGradient pointerEvents="none" colors={[`${page}00`, page]} locations={[0, 0.64]} style={[StyleSheet.absoluteFill, { top: bottom }]} />
			<Glass
				clear
				radius={999}
				style={{
					position: "absolute",
					left: 12,
					right: 12,
					bottom,
					minHeight: 68,
					flexDirection: "row",
					alignItems: "center",
					paddingLeft: 8,
					paddingRight: 6,
				}}
			>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={t("Snap a schedule")}
					onPress={go("scan")}
					className="active:opacity-70"
					style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
				>
					<UiIcon name="camera" size={26} color={token(dark, "mutedForeground")} />
				</Pressable>
				<Pressable
					testID="calendar-create"
					accessibilityRole="button"
					accessibilityLabel={t("Add a task")}
					onPress={go("type")}
					className="active:opacity-70"
					style={{ flex: 1, minWidth: 0, minHeight: 56, justifyContent: "center", paddingLeft: 4 }}
				>
					<T v="t3" className="text-muted-foreground" numberOfLines={1}>
						{t("Add task")}
					</T>
				</Pressable>
				<Pressable
					testID="capture-voice"
					accessibilityRole="button"
					accessibilityLabel={t("Speak")}
					onPress={go("voice")}
					className="active:opacity-70"
					style={{ width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", backgroundColor: token(dark, "mint") }}
				>
					<UiIcon name="mic" size={28} color={token(dark, "mintForeground")} />
				</Pressable>
			</Glass>
		</View>
	);
}

/** Away from today, one pill over the dock jumps back; the arrow points the way today lies (mockups/ui.js `todayPill`). */
export function TodayPill({ ahead, onPress }: { ahead: boolean; onPress: () => void }) {
	const dark = useColorScheme().isDarkColorScheme;
	const ink = token(dark, "foreground");
	return (
		<Animated.View entering={APPEAR} exiting={LEAVE} pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: useDockBottom() + 80, alignItems: "center" }}>
			<Pressable testID="home.today" accessibilityRole="button" accessibilityLabel={t("Today")} onPress={onPress} className="active:opacity-70">
				<Glass radius={999} clear style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 2, paddingLeft: 8, paddingRight: 18 }}>
					<UiIcon name={ahead ? "left" : "right"} size={22} color={ink} />
					<T w="semibold">
						{t("Today")}
					</T>
				</Glass>
			</Pressable>
		</Animated.View>
	);
}
