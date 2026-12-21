import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, type NativeScrollEvent, type NativeSyntheticEvent, View } from "react-native";
import { useReducedMotion } from "@/lib/motion";
import { type PageUnit, pageIndex, pageSpan, UNIT } from "@/lib/week";

/**
 * Weeks or months side by side on a natively paged list: the finger moves them, the page is reported once the page settles.
 * A new `at` from outside scrolls there without being reported back.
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
	const [width, setWidth] = useState(0);
	const anchor = useRef(at).current;
	const span = useMemo(() => pageSpan(unit, anchor, first, last), [unit, anchor, first?.getTime(), last?.getTime()]);
	const u = UNIT[unit];
	const monday = u.start(at);
	const shown = useRef(monday.getTime());
	const list = useRef<FlatList<number>>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const drag = useRef(false);
	const data = useMemo(() => Array.from({ length: span.count }, (_, i) => i), [span.count]);

	// From outside: scroll there, quietly.
	useEffect(() => {
		if (!width || shown.current === monday.getTime()) return;
		shown.current = monday.getTime();
		list.current?.scrollToOffset({ offset: pageIndex(unit, span.base, span.count, monday) * width, animated: !reduce });
	}, [monday.getTime(), width]);
	useEffect(() => () => clearTimeout(timer.current), []);

	const report = (x: number) => {
		const m = u.add(span.base, Math.min(span.count - 1, Math.max(0, Math.round(x / width))));
		if (m.getTime() === shown.current) return;
		shown.current = m.getTime();
		onPage(m);
	};
	// Web fires no momentum end, so a pause in scrolling also settles.
	const later = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
		const x = e.nativeEvent.contentOffset.x;
		clearTimeout(timer.current);
		timer.current = setTimeout(() => !drag.current && report(x), 80);
	};

	return (
		<View onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
			{width ? (
				<FlatList
					key={width}
					ref={list}
					horizontal
					pagingEnabled
					data={data}
					keyExtractor={(i) => String(i)}
					extraData={renderPage}
					getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
					initialScrollIndex={pageIndex(unit, span.base, span.count, monday)}
					windowSize={3}
					initialNumToRender={1}
					maxToRenderPerBatch={2}
					showsHorizontalScrollIndicator={false}
					scrollEventThrottle={16}
					onScroll={later}
					onScrollBeginDrag={() => (drag.current = true)}
					onScrollEndDrag={(e) => {
						drag.current = false;
						later(e);
					}}
					onMomentumScrollEnd={(e) => {
						clearTimeout(timer.current);
						report(e.nativeEvent.contentOffset.x);
					}}
					renderItem={({ item }) => <View style={{ width }}>{renderPage(u.add(span.base, item))}</View>}
				/>
			) : null}
		</View>
	);
}
