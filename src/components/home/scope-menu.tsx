import { View } from "react-native";
import Animated from "react-native-reanimated";
import { T } from "@/components/home/t";
import { UiIcon } from "@/components/Icons";
import { ListRow, Panel } from "@/components/ui/panel";
import { t } from "@/lib/i18n";
import { APPEAR } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

export type Reach = "one" | "all";

/** How far a change to a repeating item goes: this sitting or the series. Drops open where the change was made; `value` marks a pick already made. */
export function ScopeMenu({ count, value, onPick, disabled }: { count: number; value?: Reach; onPick: (reach: Reach) => void; disabled?: boolean }) {
	const dark = useColorScheme().isDarkColorScheme;
	const row = (reach: Reach, title: string, sub?: string) => (
		<ListRow
			key={reach}
			testID={`edit.reach.${reach}`}
			lead={<UiIcon name={reach === "one" ? "week" : "repeat"} size={24} color={token(dark, "foreground")} />}
			title={title}
			sub={sub}
			label={[title, sub, value === reach ? t("Selected") : ""].filter(Boolean).join(", ")}
			right={value === reach ? <UiIcon name="check" size={24} color={token(dark, "mintInk")} /> : undefined}
			onPress={disabled ? undefined : () => onPick(reach)}
		/>
	);
	return (
		<Animated.View entering={APPEAR} testID="edit.reach" accessibilityLiveRegion="polite" style={{ marginTop: 12 }}>
			<View style={{ paddingHorizontal: 4, paddingBottom: 8 }}>
				<T w="semibold">{t("Change which ones?")}</T>
			</View>
			<Panel>
				{row("one", t("This one only"))}
				{row("all", t("Whole series"), t("{count} sessions", { count }))}
			</Panel>
		</Animated.View>
	);
}
