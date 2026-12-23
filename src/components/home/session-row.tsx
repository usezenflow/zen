import * as Haptics from "expo-haptics";
import type { ReactNode } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { T } from "@/components/home/t";
import { DANGER_FILL } from "@/components/ui/button";
import { Check, Times } from "@/components/ui/panel";
import { Text } from "@/components/ui/text";
import { KIND_TOKENS, type Kind, TypeBadge } from "@/components/ui/type-badge";
import { t } from "@/lib/i18n";
import { springTo, useReducedMotion } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** A swipe past this many points deletes the row; shorter drags spring back. */
const REMOVE_PX = 90;
/** Width of the "Delete" panel the swipe uncovers (mockups `.behind`). */
const BEHIND_PX = 96;

/** The drag starts after this many points, so they are taken off or the row would jump. */
const GRAB_PX = 12;

/** Kinds that can be finished. */
const DOABLE: Kind[] = ["task", "study", "asg"];

/** Row state (mockups `.rowi`): now has a progress bar, past dims, lift is the row being moved. */
export type RowState = "" | "now" | "done" | "late" | "moved" | "past" | "lift";

const TAG: Partial<Record<RowState, { kind: Kind; label: string }>> = {
	late: { kind: "exam", label: "Late" },
	moved: { kind: "study", label: "Moved" },
};

/** The title with each matched span on a hit fill, for search. */
function marked(title: string, marks: [number, number][], hit: string): ReactNode[] {
	const out: ReactNode[] = [];
	let at = 0;
	marks.forEach(([a, b], i) => {
		out.push(title.slice(at, a));
		out.push(
			<Text key={i} style={{ backgroundColor: hit }}>
				{title.slice(a, b)}
			</Text>,
		);
		at = b;
	});
	out.push(title.slice(at));
	return out;
}

/** One sitting or task in a day panel: time, kind, title and meta, done check. Tap opens; swipe left deletes it. */
export function SessionRow({
	kind,
	title,
	meta,
	start,
	end,
	state = "",
	pct = 0,
	closed = false,
	marks = [],
	onOpen,
	onDone,
	onRemove,
	testID,
}: {
	kind: Kind;
	title: string;
	meta: string;
	start: string;
	end?: string;
	state?: RowState;
	/** Progress of a running session, 0 to 100. */
	pct?: number;
	/** Past its tick window and undone: the check shows a lock. */
	closed?: boolean;
	/** Title spans the query matched. */
	marks?: [number, number][];
	/** Left out for a row with nothing to open: it is not a button. */
	onOpen?: () => void;
	onDone?: () => void;
	onRemove?: () => void;
	testID?: string;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const reduce = useReducedMotion();
	const { fontScale, width } = useWindowDimensions();
	// Large text or a narrow screen: the time goes on its own line above the title.
	const stacked = fontScale > 1.3 || width < 360;
	const done = state === "done";
	const doable = DOABLE.includes(kind);
	const x = useSharedValue(0);
	const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

	const remove = () => {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
		onRemove?.();
	};
	const pan = Gesture.Pan()
		.enabled(!!onRemove && !done)
		// Left only: a drag to the right goes to the pager, for the day before.
		.activeOffsetX(-GRAB_PX)
		.failOffsetX(GRAB_PX)
		.failOffsetY([-10, 10])
		.onUpdate((e) => {
			x.value = Math.max(-BEHIND_PX, Math.min(0, e.translationX + GRAB_PX));
		})
		.onEnd((e) => {
			if (e.translationX < -REMOVE_PX) runOnJS(remove)();
			x.value = springTo(0, reduce);
		});

	const behind = done || state === "past";
	const tag = TAG[state];
	const said = [meta, tag ? t(tag.label) : done ? t("Done") : state === "now" ? t("Now") : ""].filter(Boolean).join(", ");
	const tone = tag ? KIND_TOKENS[tag.kind] : null;
	const titleStyle = done ? { textDecorationLine: "line-through" as const, color: token(dark, "mutedForeground") } : state === "past" ? { color: token(dark, "mutedForeground") } : undefined;
	const timeColor = state === "late" ? token(dark, "kindExamInk") : behind ? token(dark, "mutedForeground") : undefined;

	return (
		<GestureDetector gesture={pan}>
			<Animated.View style={slide}>
				<Pressable
					testID={testID}
					accessibilityRole={onOpen ? "button" : undefined}
					className={onOpen ? "active:opacity-70" : undefined}
					accessibilityLabel={`${start} ${title}`}
					// What the tag, the strike-through and the progress bar show.
					accessibilityValue={said ? { text: said } : undefined}
					// The check sits inside this button, where a screen reader cannot reach it.
					accessibilityActions={onDone && !done ? [{ name: "done", label: t("Done") }] : undefined}
					onAccessibilityAction={(e) => e.nativeEvent.actionName === "done" && onDone?.()}
					onPress={onOpen}
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 10,
						minHeight: 76,
						paddingVertical: 10,
						paddingLeft: 16,
						paddingRight: doable ? 4 : 16,
						backgroundColor: state === "lift" ? token(dark, "glassFloating") : undefined,
					}}
				>
					{stacked ? null : (
						<View style={{ flexShrink: 0, minWidth: 56 * fontScale }}>
							<Times start={start} end={end} color={timeColor} />
						</View>
					)}
					<TypeBadge kind={kind} size="row" quiet={behind} />
					<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
						{stacked ? <Times line start={start} end={end} color={timeColor} /> : null}
						{marks.length ? (
							<T v="t3" style={titleStyle}>
								{marked(title, marks, token(dark, "hit"))}
							</T>
						) : (
							<T v="t3" style={titleStyle}>
								{title}
							</T>
						)}
						{meta || tag ? (
							<View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8, rowGap: 2 }}>
								{tag && tone ? (
									<View
										style={{
											minHeight: 24,
											paddingHorizontal: 9,
											borderRadius: 12,
											justifyContent: "center",
											backgroundColor: token(dark, tone.fill),
										}}
									>
										<T v="meta" w="semibold" style={{ color: token(dark, tone.ink) }}>
											{t(tag.label)}
										</T>
									</View>
								) : null}
								{meta ? (
									<T v="meta" style={[{ flexShrink: 1 }, state === "now" ? { color: token(dark, "live") } : null]}>
										{meta}
									</T>
								) : null}
							</View>
						) : null}
					</View>
					{doable ? (
						<View style={{ width: 46 }}>
							{onDone ? <Check on={done} closed={closed && !done} onPress={onDone} label={closed && !done ? t("Too late to tick off") : t("Done")} /> : null}
						</View>
					) : null}
					{state === "now" ? (
						<View
							style={{
								position: "absolute",
								left: 0,
								bottom: 0,
								height: 3,
								width: `${Math.max(0, Math.min(100, pct))}%`,
								backgroundColor: token(dark, "bar"),
								borderTopRightRadius: 2,
								borderBottomRightRadius: 2,
							}}
						/>
					) : null}
				</Pressable>
				{onRemove && !done ? (
					<View
						pointerEvents="none"
						className={DANGER_FILL}
						style={{
							position: "absolute",
							top: 0,
							bottom: 0,
							right: -BEHIND_PX,
							width: BEHIND_PX,
							alignItems: "center",
							justifyContent: "center",
						}}
					>
						{/* Capped: the strip behind the row is as wide as the swipe. */}
						<T w="semibold" numberOfLines={1} maxFontSizeMultiplier={1.4} style={{ color: token(dark, "destructive") }}>
							{t("Delete")}
						</T>
					</View>
				) : null}
			</Animated.View>
		</GestureDetector>
	);
}
