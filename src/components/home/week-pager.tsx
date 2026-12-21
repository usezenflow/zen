import { type ReactNode, useEffect, useRef } from "react";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { timeTo, useReducedMotion } from "@/lib/motion";
import { type PageUnit, UNIT } from "@/lib/week";

/**
 * One week or month at a time: a swipe past 40 points turns the page (left is forward) and the new page slides in,
 * as the day pages do. A FlatList pager drew nothing on RN 0.88 when it opened a year in, so there is no list here.
 */
export function WeekPager({
	unit = "week",
	at,
	first,
	last,
	renderPage,
	onPage,
}: {
	unit?: PageUnit;
	/** Any day of the shown page; its start is used. */
	at: Date;
	first?: Date;
	last?: Date;
	renderPage: (start: Date) => ReactNode;
	onPage: (start: Date) => void;
}) {
	const reduce = useReducedMotion();
	const u = UNIT[unit];
	const page = u.start(at);
	const ms = page.getTime();

	// The page slides the way time runs, from 56 points at .3 opacity.
	const slide = useSharedValue(0);
	const fade = useSharedValue(1);
	const prev = useRef(ms);
	useEffect(() => {
		const dir = ms > prev.current ? 1 : -1;
		const moved = ms !== prev.current;
		prev.current = ms;
		if (!moved || reduce) return;
		slide.value = dir * 56;
		fade.value = 0.3;
		slide.value = timeTo(0, false, 220);
		fade.value = timeTo(1, false, 220);
	}, [ms, reduce, slide, fade]);
	const style = useAnimatedStyle(() => ({ transform: [{ translateX: slide.value }], opacity: fade.value }));

	const turn = (dir: 1 | -1) => {
		const next = u.add(page, dir);
		if ((first && next < u.start(first)) || (last && next > u.start(last))) return;
		onPage(next);
	};
	const pan = Gesture.Pan()
		.activeOffsetX([-20, 20])
		.failOffsetY([-15, 15])
		.onEnd((e) => {
			if (Math.abs(e.translationX) > 40) runOnJS(turn)(e.translationX < 0 ? 1 : -1);
		});

	return (
		<GestureDetector gesture={pan}>
			<Animated.View style={style}>{renderPage(page)}</Animated.View>
		</GestureDetector>
	);
}
