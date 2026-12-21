import { View } from "react-native";
import { HalvesMark } from "@/components/brand/halves-mark";
import { NAV_THEME } from "@/lib/constants";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

type Tone = "primary" | "onPrimary" | "muted";

/** Inline loading mark: the halves swapping sides (components/brand/halves-mark.tsx). `color` overrides the tone. */
export function Spinner({ size = 20, tone = "primary", color, testID }: { size?: number; tone?: Tone; color?: string; testID?: string }) {
	const { isDarkColorScheme } = useColorScheme();
	const theme = isDarkColorScheme ? NAV_THEME.dark : NAV_THEME.light;
	const fill = color ?? (tone === "onPrimary" ? token(isDarkColorScheme, "primaryForeground") : tone === "muted" ? theme.mutedForeground : "grad");
	return (
		<View testID={testID} accessibilityRole="progressbar" style={{ width: size, height: size }}>
			<HalvesMark size={size} fill={fill} run />
		</View>
	);
}
