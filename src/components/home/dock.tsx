import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, StyleSheet, View } from "react-native";
import { T } from "@/components/home/t";
import { UiIcon } from "@/components/Icons";
import { Glass } from "@/components/ui/glass";
import { t } from "@/lib/i18n";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

type Mode = "scan" | "type" | "voice";

/** Camera, the line and the mic in one bar, over a fade (mockups/ui.js `dock`). Each opens capture in its mode. */
export function Dock({ onOpen }: { onOpen: (mode: Mode) => void }) {
	const dark = useColorScheme().isDarkColorScheme;
	const page = token(dark, "background");
	const go = (mode: Mode) => () => {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
		onOpen(mode);
	};
	return (
		<View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 104 + 26 }}>
			<LinearGradient pointerEvents="none" colors={[`${page}00`, page]} locations={[0, 0.64]} style={[StyleSheet.absoluteFill, { top: 26 }]} />
			<Glass
				clear
				radius={999}
				style={{
					position: "absolute",
					left: 12,
					right: 12,
					bottom: 26,
					height: 68,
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
					style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
				>
					<UiIcon name="camera" size={26} color={token(dark, "foreground")} />
				</Pressable>
				<Pressable
					testID="calendar-create"
					accessibilityRole="button"
					accessibilityLabel={t("Add a task")}
					onPress={go("type")}
					style={{ flex: 1, minWidth: 0, height: 56, justifyContent: "center", paddingLeft: 4 }}
				>
					<T size={19} lh={26.6} className="text-muted-foreground" numberOfLines={1}>
						{t("Add task")}
					</T>
				</Pressable>
				<Pressable
					testID="capture-voice"
					accessibilityRole="button"
					accessibilityLabel={t("Speak")}
					onPress={go("voice")}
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
		<View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 106, alignItems: "center" }}>
			<Pressable testID="home.today" accessibilityRole="button" accessibilityLabel={t("Today")} onPress={onPress} className="active:opacity-70">
				<Glass radius={999} clear style={{ height: 48, flexDirection: "row", alignItems: "center", gap: 2, paddingLeft: 8, paddingRight: 18 }}>
					<UiIcon name={ahead ? "left" : "right"} size={22} color={ink} />
					<T size={17} lh={23.8} w="semibold">
						{t("Today")}
					</T>
				</Glass>
			</Pressable>
		</View>
	);
}
