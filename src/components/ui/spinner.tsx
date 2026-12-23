import { useEffect } from "react";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { HalvesMark } from "@/components/brand/halves-mark";
import { NAV_THEME } from "@/lib/constants";
import { useReducedMotion } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

type Tone = "primary" | "onPrimary" | "muted";

/** Inline loading mark: the koi turning in place, still under Reduce Motion. `color` overrides the tone. */
export function Spinner({ size = 20, tone = "primary", color, testID }: { size?: number; tone?: Tone; color?: string; testID?: string }) {
	const { isDarkColorScheme } = useColorScheme();
	const theme = isDarkColorScheme ? NAV_THEME.dark : NAV_THEME.light;
	const fill = color ?? (tone === "onPrimary" ? token(isDarkColorScheme, "primaryForeground") : tone === "muted" ? theme.mutedForeground : "grad");
	const reduce = useReducedMotion();
	const turn = useSharedValue(0);
	useEffect(() => {
		if (reduce) return;
		turn.value = withRepeat(withTiming(360, { duration: 1200, easing: Easing.linear }), -1, false);
		return () => {
			cancelAnimation(turn);
			turn.value = 0;
		};
	}, [reduce, turn]);
	const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
	return (
		<Animated.View testID={testID} accessibilityRole="progressbar" style={[{ width: size, height: size }, spin]}>
			<HalvesMark size={size} fill={fill} />
		</Animated.View>
	);
}
