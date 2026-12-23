import { useEffect } from "react";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { KoiMark } from "@/components/brand/koi";
import { t } from "@/lib/i18n";
import { useReducedMotion } from "@/lib/motion";

/** The koi turning in place while work runs; static under Reduce Motion. */
export function SpinKoi({ size = 72, spin = true }: { size?: number; spin?: boolean }) {
	const reduce = useReducedMotion();
	const running = spin && !reduce;
	const turn = useSharedValue(0);
	useEffect(() => {
		if (!running) {
			cancelAnimation(turn);
			turn.value = 0;
			return;
		}
		turn.value = withRepeat(withTiming(360, { duration: 2400, easing: Easing.linear }), -1, false);
		return () => cancelAnimation(turn);
	}, [running, turn]);
	const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
	return (
		<Animated.View accessible accessibilityRole="progressbar" accessibilityLabel={t("Loading")} style={style}>
			<KoiMark size={size} />
		</Animated.View>
	);
}
