import { Pressable } from "react-native";
import { T } from "@/components/home/t";
import { Glass } from "@/components/ui/glass";
import { TypeBadge } from "@/components/ui/type-badge";
import { t } from "@/lib/i18n";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** An exam as one quiet line: title, days left, prep sittings done (mockups/ui.js `examStrip`, ui.css `.strip`). */
export function ExamLine({
	title,
	daysLeft,
	done,
	total,
	onPress,
	testID,
}: {
	title: string;
	/** Left out for an exam already taken. */
	daysLeft?: number;
	done: number;
	total: number;
	onPress?: () => void;
	testID?: string;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const left = daysLeft === undefined ? t("Taken") : daysLeft > 0 ? `${daysLeft} ${t("days")}` : t("Today");
	return (
		<Pressable
			testID={testID}
			accessibilityRole="button"
			accessibilityLabel={`${title}, ${left}, ${t("{done}/{total} sessions", { done, total })}`}
			onPress={onPress}
			className="mt-3"
		>
			<Glass radius={28} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, paddingLeft: 8, paddingRight: 16 }}>
				<TypeBadge kind="exam" size="mid" />
				<T v="t3" lh={23.75} numberOfLines={2} style={{ flex: 1, minWidth: 0 }}>
					{title}
				</T>
				<T v="meta" style={{ fontVariant: ["tabular-nums"] }}>
					{left}
				</T>
				<T size={17} lh={23.8} w="semibold" style={{ color: token(dark, "foreground"), fontVariant: ["tabular-nums"] }}>
					{`${done}/${total}`}
				</T>
			</Glass>
		</Pressable>
	);
}
