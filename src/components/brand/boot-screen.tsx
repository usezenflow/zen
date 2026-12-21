import { UI } from "@/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { KoiMark } from "@/components/brand/koi";
import { Wordmark } from "@/components/logo";
import { Aurora } from "@/components/ui/glass-kit";
import { useLanguage } from "@/hooks/use-language";
import { DURATION, useReducedMotion } from "@/lib/motion";
import { useColorScheme } from "@/lib/useColorScheme";

/** Shown for at least this long, so a fast launch doesn't flash and vanish. */
const MIN_VISIBLE_MS = 1800;
/** Mark size in points. */
const MARK = 132;
const RISE = Easing.bezier(0.2, 0.8, 0.2, 1);

/**
 * Our own splash, laid over the app while it starts (session check, route
 * redirect): the ink koi and wordmark on paper with the
 * aurora. The native splash is flat paper with no mark, so the koi rises in as the app starts. Lifts once `ready`
 * and the minimum time has passed.
 */
export function BootScreen({
	ready,
	onShown,
	onDone,
}: {
	ready: boolean;
	/** Called once this screen has painted, so the native splash can lift without a blank frame. */
	onShown: () => void;
	onDone: () => void;
}) {
	useLanguage();
	const { isDarkColorScheme } = useColorScheme();
	const { background: paper, foreground: ink } = UI[isDarkColorScheme ? "dark" : "light"];
	const reduceMotion = useReducedMotion();
	const [shown, setShown] = useState(false);
	const [minElapsed, setMinElapsed] = useState(false);
	const intro = useSharedValue(0);
	const exit = useSharedValue(0);

	useEffect(() => {
		intro.value = withTiming(1, { duration: reduceMotion ? 0 : 700, easing: RISE });
	}, [intro, reduceMotion]);

	// Timers run from the first painted frame, not from mount: the native splash
	// is still covering us until then, so counting earlier would shorten what the
	// user actually sees and let a fast launch flash straight past.
	useEffect(() => {
		if (!shown) return;
		const min = setTimeout(() => setMinElapsed(true), MIN_VISIBLE_MS);
		return () => clearTimeout(min);
	}, [shown]);

	// Painted = laid out, then two frames for the backdrop's SVG to rasterise.
	const shownOnce = useRef(false);
	const handleLayout = useCallback(() => {
		if (shownOnce.current) return;
		shownOnce.current = true;
		requestAnimationFrame(() =>
			requestAnimationFrame(() => {
				setShown(true);
				onShown();
			}),
		);
	}, [onShown]);

	// Lift only once the app underneath has had two frames to paint, so the
	// fade reveals a drawn screen instead of a blank one.
	useEffect(() => {
		if (!(ready && minElapsed)) return;
		let cancelled = false;
		let raf2 = 0;
		const lift = () => {
			if (cancelled) return;
			exit.value = withTiming(
				1,
				{
					duration: reduceMotion ? 150 : DURATION.slow,
					easing: Easing.out(Easing.cubic),
				},
				(finished) => {
					if (finished) runOnJS(onDone)();
				},
			);
		};
		const raf1 = requestAnimationFrame(() => {
			raf2 = requestAnimationFrame(lift);
		});
		return () => {
			cancelled = true;
			cancelAnimationFrame(raf1);
			cancelAnimationFrame(raf2);
		};
	}, [ready, minElapsed, reduceMotion, exit, onDone]);

	const rootStyle = useAnimatedStyle(() => ({
		opacity: 1 - exit.value,
		transform: [{ scale: reduceMotion ? 1 : 1 + 0.05 * exit.value }],
	}));
	const auroraStyle = useAnimatedStyle(() => ({ opacity: intro.value }));
	const markStyle = useAnimatedStyle(() => ({
		opacity: intro.value,
		transform: [{ translateY: (1 - intro.value) * 10 }, { scale: 0.97 + 0.03 * intro.value }],
	}));

	return (
		<Animated.View onLayout={handleLayout} style={[StyleSheet.absoluteFill, rootStyle, { zIndex: 100, backgroundColor: paper }]}>
			{/* The native splash is flat paper: the aurora fades in over it, matching the app beneath. */}
			<Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, auroraStyle]}>
				<Aurora />
			</Animated.View>
			<View pointerEvents="none" className="flex-1 items-center justify-center gap-[18px]">
				<Animated.View style={markStyle}>
					<KoiMark size={MARK} color={ink} eye={paper} />
				</Animated.View>
				<Wordmark size={46} color={ink} />
			</View>
		</Animated.View>
	);
}
