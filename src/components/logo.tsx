import { useEffect } from "react";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { useReducedMotion } from "@/lib/motion";

/** The lowercase "zenflow" wordmark in Geist, rising in once. */
export function Wordmark({
	size = 46,
	color,
}: {
	/** Font size in px. */
	size?: number;
	color: string;
}) {
	const reduceMotion = useReducedMotion();
	const rise = useSharedValue(reduceMotion ? 1 : 0);
	useEffect(() => {
		if (!reduceMotion) {
			rise.value = withDelay(100, withTiming(1, { duration: 800, easing: Easing.bezier(0.2, 0.8, 0.2, 1) }));
		}
	}, [reduceMotion, rise]);
	const style = useAnimatedStyle(() => ({
		opacity: rise.value,
		transform: [{ translateY: (1 - rise.value) * 10 }, { scale: 0.97 + 0.03 * rise.value }],
	}));

	return (
		<Animated.Text
			style={[
				{
					fontFamily: "Geist-Medium",
					fontSize: size,
					lineHeight: size,
					letterSpacing: -0.05 * size,
					color,
				},
				style,
			]}
		>
			zenflow
		</Animated.Text>
	);
}
