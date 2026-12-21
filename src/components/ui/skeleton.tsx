import { LinearGradient } from "expo-linear-gradient";
import * as React from "react";
import { View, type ViewProps } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from "react-native-reanimated";
import { useReducedMotion } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";
import { cn } from "@/lib/utils";

/** Two periods of the mockups' gradient, each twice the box wide: line to 25%, button tone at 50%, line from 75%. */
const STOPS = [0, 0.125, 0.25, 0.375, 0.625, 0.75, 0.875, 1] as const;

/** Mockups' `.skel`: the gradient sweeps one period every 1.4 s, radius 14. Still under reduced motion. */
function Skeleton({
	className,
	style,
	delay = 0,
	...props
}: ViewProps & {
	className?: string;
	/** Milliseconds before the first sweep, to stagger neighbours. */
	delay?: number;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const reduce = useReducedMotion();
	const [width, setWidth] = React.useState(0);
	const sweep = useSharedValue(0);

	React.useEffect(() => {
		if (reduce) return;
		sweep.value = withDelay(delay, withRepeat(withTiming(1, { duration: 1400, easing: Easing.linear }), -1, false));
	}, [reduce, delay, sweep]);

	const moving = useAnimatedStyle(() => ({ transform: [{ translateX: sweep.value * width * 2 }] }));
	const line = token(dark, "line");
	const btn = token(dark, "btn");
	return (
		<View className={cn("overflow-hidden rounded-[14px]", className)} style={style} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} {...props}>
			<Animated.View style={[{ position: "absolute", top: 0, bottom: 0, left: -width * 2, width: width * 4 }, moving]}>
				<LinearGradient
					colors={[line, line, btn, line, line, btn, line, line]}
					locations={STOPS}
					start={{ x: 0, y: 0 }}
					end={{ x: 1, y: 0 }}
					style={{ flex: 1 }}
				/>
			</Animated.View>
		</View>
	);
}

export { Skeleton };
