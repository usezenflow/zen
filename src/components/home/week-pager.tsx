import { memo, type ReactNode, useDeferredValue, useEffect, useState } from "react";
import { type LayoutChangeEvent, View, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { LayoutAnimationConfig, runOnJS, runOnUI, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { DURATION, SPRING, timeTo, useReducedMotion } from "@/lib/motion";
import { type PageUnit, UNIT } from "@/lib/week";

/** Points a drag, plus a tenth of a second of its speed, must cover to turn the page. */
const TURN_PX = 60;

interface PageProps {
	slot: number;
	gap: number;
	current: boolean;
	ms: number;
	renderPage: (start: Date) => ReactNode;
}

/** Memoised, so the pager's own re-render after a slide draws no page again. */
const Page = memo(function Page({ slot, gap, current, ms, renderPage }: PageProps) {
	return (
		<View
			testID={current ? "pager.current" : undefined}
			pointerEvents={current ? "auto" : "none"}
			accessibilityElementsHidden={!current}
			importantForAccessibility={current ? "auto" : "no-hide-descendants"}
			style={{ position: current ? "relative" : "absolute", top: 0, left: `${slot * 100}%`, width: "100%", transform: [{ translateX: slot * gap }] }}
		>
			{/* A page that slides in or is dropped plays no fades of its own. */}
			<LayoutAnimationConfig skipEntering skipExiting>
				{renderPage(new Date(ms))}
			</LayoutAnimationConfig>
		</View>
	);
});

/**
 * Pages side by side: the finger moves them, and a page keeps its slot once drawn, so a turn only moves the track.
 * A jump of any length takes the next slot. A FlatList pager drew nothing on RN 0.88 when it opened a year in.
 */
export function WeekPager({
	unit = "week",
	at,
	first,
	last,
	gap = 0,
	above,
	style,
	renderPage,
	onPage,
}: {
	unit?: PageUnit;
	/** Any day of the shown page; its start is used. */
	at: Date;
	first?: Date;
	last?: Date;
	/** Points between two pages; the screen margin or more, so a neighbour never shows at rest. */
	gap?: number;
	/** Stays put while the pages slide, but a swipe on it turns them too. */
	above?: ReactNode;
	/** Of the swipe area; grown past the pages, its empty part takes swipes as well. */
	style?: ViewStyle;
	renderPage: (start: Date) => ReactNode;
	onPage: (start: Date) => void;
}) {
	const reduce = useReducedMotion();
	const u = UNIT[unit];
	const page = u.start(at);
	const ms = page.getTime();

	// `trail` holds the pages just left, by slot, until the slide is over.
	const [state, setState] = useState({ ms, slot: 0, trail: {} as Record<number, number> });
	let shown = state;
	if (state.ms !== ms) {
		// The header above already slides to this day, so the page changes in place: one motion, not two.
		const still = u.header !== null && u.header(at).getTime() !== u.header(new Date(state.ms)).getTime();
		shown = still ? { ...state, ms } : { ms, slot: state.slot + (ms > state.ms ? 1 : -1), trail: { ...state.trail, [state.slot]: state.ms } };
		setState(shown);
	}
	const { slot, trail } = shown;

	const width = useSharedValue(0);
	/** Where the track is, in slots. */
	const pos = useSharedValue(0);
	/** The slot it rests on or slides to. */
	const goal = useSharedValue(0);
	const grab = useSharedValue(0);
	useEffect(() => {
		// After a swipe the track is already on its way; sliding again would restart its ease-out.
		runOnUI(() => {
			"worklet";
			if (goal.value === slot) return;
			goal.value = slot;
			pos.value = timeTo(slot, reduce, DURATION.slow);
		})();
		const id = setTimeout(() => setState((s) => ({ ...s, trail: {} })), DURATION.slow + 250);
		return () => clearTimeout(id);
	}, [slot, reduce, goal, pos]);
	const track = useAnimatedStyle(() => ({ transform: [{ translateX: -pos.value * (width.value + gap) }] }));

	const hasPrev = !first || u.add(page, -1) >= u.start(first);
	const hasNext = !last || u.add(page, 1) <= u.start(last);
	const turn = (dir: number) => {
		const next = u.add(page, dir);
		setState({ ms: next.getTime(), slot: slot + dir, trail: { ...trail, [slot]: ms } });
		onPage(next);
	};
	const pan = Gesture.Pan()
		.activeOffsetX([-20, 20])
		.failOffsetY([-15, 15])
		.onStart((e) => {
			grab.value = pos.value + e.translationX / (width.value + gap);
		})
		.onUpdate((e) => {
			const to = grab.value - e.translationX / (width.value + gap);
			pos.value = Math.max(hasPrev ? slot - 1 : slot, Math.min(hasNext ? slot + 1 : slot, to));
		})
		.onEnd((e, success) => {
			const moved = success ? e.translationX + e.velocityX * 0.1 : 0;
			const dir = moved < -TURN_PX && hasNext ? 1 : moved > TURN_PX && hasPrev ? -1 : 0;
			if (dir) {
				goal.value = slot + dir;
				runOnJS(turn)(dir);
			}
			// Lands at the speed the finger let go, without swinging past the page.
			pos.value = reduce ? goal.value : withSpring(goal.value, { ...SPRING.flow, velocity: -e.velocityX / (width.value + gap), overshootClamping: true });
		});

	// The neighbours are drawn after this page is on screen, in a render a tap can interrupt.
	const shownKey = `${slot}:${ms}`;
	const settled = useDeferredValue(shownKey, "") === shownKey;
	const around = settled ? [...(hasPrev ? [slot - 1] : []), slot, ...(hasNext ? [slot + 1] : [])] : [slot];
	const slots = [...new Set([...around, ...Object.keys(trail).map(Number)])].sort((a, b) => a - b);

	return (
		<GestureDetector gesture={pan}>
			<View collapsable={false} style={style}>
				{above}
				<Animated.View
					style={track}
					onLayout={(e: LayoutChangeEvent) => {
						width.value = e.nativeEvent.layout.width;
					}}
				>
					{slots.map((n) => {
						const start = n === slot ? ms : (trail[n] ?? u.add(page, n - slot).getTime());
						return <Page key={`${n}:${start}`} slot={n} gap={gap} current={n === slot} ms={start} renderPage={renderPage} />;
					})}
				</Animated.View>
			</View>
		</GestureDetector>
	);
}
