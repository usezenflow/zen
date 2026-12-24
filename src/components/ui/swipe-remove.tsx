import * as Haptics from "expo-haptics";
import type { ReactNode } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { T } from "@/components/home/t";
import { DANGER_FILL } from "@/components/ui/button";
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

/** A panel row that a swipe to the left deletes. Without `onRemove` it does not move. `label` makes a row with no button in it one stop for a screen reader, with Delete as its action. */
export function SwipeRemove({ onRemove, label, children }: { onRemove?: () => void; label?: string; children: ReactNode }) {
	const dark = useColorScheme().isDarkColorScheme;
	const reduce = useReducedMotion();
	const x = useSharedValue(0);
	const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

	const remove = () => {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
		onRemove?.();
	};
	const pan = Gesture.Pan()
		.enabled(!!onRemove)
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

	return (
		<GestureDetector gesture={pan}>
			<Animated.View
				style={slide}
				accessible={!!label}
				accessibilityLabel={label}
				accessibilityActions={label && onRemove ? [{ name: "delete", label: t("Delete") }] : undefined}
				onAccessibilityAction={(e) => e.nativeEvent.actionName === "delete" && onRemove?.()}
			>
				{children}
				{onRemove ? (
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
