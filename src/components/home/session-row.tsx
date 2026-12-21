import * as Haptics from "expo-haptics";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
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
	onOpen: () => void;
	onDone?: () => void;
	onRemove?: () => void;
	testID?: string;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const reduce = useReducedMotion();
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
		.activeOffsetX([-12, 12])
		.failOffsetY([-10, 10])
		.onUpdate((e) => {
			x.value = Math.max(-BEHIND_PX, Math.min(0, e.translationX));
		})
		.onEnd((e) => {
			if (e.translationX < -REMOVE_PX) runOnJS(remove)();
			x.value = springTo(0, reduce);
		});

	const tag = TAG[state];
	const tone = tag ? KIND_TOKENS[tag.kind] : null;
	const titleStyle = done ? { textDecorationLine: "line-through" as const, opacity: 0.6 } : undefined;

	return (
		<GestureDetector gesture={pan}>
			<Animated.View style={[{ opacity: state === "past" ? 0.5 : 1 }, slide]}>
				<Pressable
					testID={testID}
					accessibilityRole="button"
					accessibilityLabel={`${start} ${title}`}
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
					<View style={{ width: 52, opacity: done ? 0.5 : 1 }}>
						<Times start={start} end={end} color={state === "late" ? token(dark, "kindExamInk") : undefined} />
					</View>
					<View style={{ opacity: done ? 0.5 : 1 }}>
						<TypeBadge kind={kind} size="row" />
					</View>
					<View style={{ flex: 1, minWidth: 0 }}>
						{marks.length ? (
							<T v="t3" numberOfLines={2} style={titleStyle}>
								{marked(title, marks, token(dark, "hit"))}
							</T>
						) : (
							<T v="t3" numberOfLines={2} style={titleStyle}>
								{title}
							</T>
						)}
						{meta || tag ? (
							<View style={{ flexDirection: "row", alignItems: "center" }}>
								{tag && tone ? (
									<View
										style={{
											height: 24,
											paddingHorizontal: 9,
											marginRight: 8,
											borderRadius: 12,
											justifyContent: "center",
											backgroundColor: token(dark, tone.fill),
										}}
									>
										<T size={15} lh={21} w="semibold" style={{ color: token(dark, tone.ink) }}>
											{t(tag.label)}
										</T>
									</View>
								) : null}
								<T v="meta" numberOfLines={1} style={[{ flexShrink: 1 }, state === "now" ? { color: token(dark, "live") } : null]}>
									{meta}
								</T>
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
						<T size={17} w="semibold" numberOfLines={1} style={{ color: token(dark, "destructive") }}>
							{t("Delete")}
						</T>
					</View>
				) : null}
			</Animated.View>
		</GestureDetector>
	);
}
