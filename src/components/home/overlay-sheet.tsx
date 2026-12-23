import { type ReactNode, type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Glass } from "@/components/ui/glass";
import { t } from "@/lib/i18n";
import { DURATION, EASE_OUT, SPRING, springTo, timeTo, useReducedMotion } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

const CLOSE_DISTANCE = 100;
const CLOSE_VELOCITY = 800;
/** The largest level, cast up over the page. */
const SHADOW = "0px -12px 56px rgba(0, 0, 0, 0.32)";

export interface OverlaySheetHandle {
	/** Slides the sheet out, then calls `onClose`. */
	dismiss: () => void;
}

/**
 * A sheet docked to the bottom over a dim scrim, above everything including the tab bar and keyboard
 * (mockups/ui.css `.dim` and `.sheet`). Its own window, so the tabs cannot cover it.
 * Slides up, drags down from the grabber; every dismissal animates out, then calls `onClose` once.
 * To close it from code, call `dismiss()` on its ref; `onClose` is then safe to open another sheet from.
 */
export function OverlaySheet({
	ref,
	onClose,
	soft = false,
	children,
}: {
	ref?: Ref<OverlaySheetHandle>;
	onClose: () => void /** Lighter scrim. The sheet is edited, not read. */;
	soft?: boolean;
	children: ReactNode;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const reduce = useReducedMotion();
	const { height } = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const ty = useSharedValue(reduce ? 0 : height);
	const show = useSharedValue(0);
	const closing = useSharedValue(false);
	const close = useRef(onClose);
	close.current = onClose;
	// "leaving" ignores taps on a sheet closed from code; "gone" takes the window down.
	const [phase, setPhase] = useState<"open" | "leaving" | "gone">("open");
	const closed = useRef(false);
	const finish = () => {
		if (closed.current) return;
		closed.current = true;
		close.current();
	};
	// iOS drops a modal presented while another is leaving, so there the window reports when it is gone.
	const slidOut = () => (Platform.OS === "ios" ? setPhase("gone") : finish());

	useEffect(() => {
		show.value = timeTo(1, reduce);
		if (!reduce) ty.value = springTo(0, false, SPRING.flow);
	}, [reduce, show, ty]);

	// Unmounted half-way out: the owner still hears that it closed.
	useEffect(
		() => () => {
			if (closing.value) finish();
		},
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[],
	);

	function dismiss() {
		"worklet";
		if (closing.value) return;
		closing.value = true;
		if (reduce) show.value = withTiming(0, { duration: DURATION.fast }, () => runOnJS(slidOut)());
		else ty.value = withTiming(height, { duration: DURATION.base, easing: EASE_OUT }, () => runOnJS(slidOut)());
	}

	useImperativeHandle(ref, () => ({
		dismiss: () => {
			setPhase((p) => (p === "open" ? "leaving" : p));
			dismiss();
		},
	}));

	const pan = Gesture.Pan()
		.onChange((e) => {
			if (!closing.value) ty.value = Math.max(0, ty.value + e.changeY);
		})
		.onEnd((e) => {
			if (closing.value) return;
			if (ty.value > CLOSE_DISTANCE || e.velocityY > CLOSE_VELOCITY) dismiss();
			else ty.value = withSpring(0, { ...SPRING.flow, velocity: e.velocityY });
		});

	const scrim = useAnimatedStyle(() => ({ opacity: reduce ? show.value : interpolate(ty.value, [0, height], [1, 0], "clamp") }));
	const sheet = useAnimatedStyle(() => ({ opacity: reduce ? show.value : 1, transform: [{ translateY: ty.value }] }));

	return (
		<Modal transparent visible={phase !== "gone"} animationType="none" statusBarTranslucent onRequestClose={() => dismiss()} onDismiss={finish}>
			<GestureHandlerRootView style={{ flex: 1 }}>
				<KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "flex-end", paddingTop: insets.top + 8 }}>
					<Animated.View style={[StyleSheet.absoluteFill, scrim]}>
						<Pressable accessibilityRole="button" accessibilityLabel={t("Close")} onPress={() => dismiss()} style={StyleSheet.absoluteFill}>
							<View style={[StyleSheet.absoluteFill, { backgroundColor: token(dark, soft ? "scrimSoft" : "scrim") }]} />
						</Pressable>
					</Animated.View>
					{/* Shrinks, so the keyboard shortens a tall sheet instead of pushing its top off the screen. */}
					<Animated.View pointerEvents={phase === "open" ? "auto" : "none"} style={[{ flexShrink: 1 }, sheet]}>
						<Glass
							radius={44}
							tint={token(dark, "sheet")}
							style={{ boxShadow: SHADOW, flexShrink: 1, marginHorizontal: 8, marginBottom: 8, maxHeight: Math.min(780, height - insets.top - 16), paddingTop: 12, paddingBottom: Math.max(26, insets.bottom) }}
						>
							<GestureDetector gesture={pan}>
								{/* 44pt hit area from the sheet's top edge; the 5pt bar sits where `.grab` does. */}
								<View collapsable={false} style={{ height: 44, marginTop: -12, marginBottom: -13, zIndex: 1, alignItems: "center", paddingTop: 12 }}>
									<View className="h-[5px] w-11 rounded-full bg-muted-foreground/[0.72]" />
								</View>
							</GestureDetector>
							<ScrollView
								contentContainerStyle={{ paddingHorizontal: 16 }}
								bounces={false}
								showsVerticalScrollIndicator={false}
								keyboardShouldPersistTaps="handled"
								style={{ flexGrow: 0, flexShrink: 1 }}
							>
								{children}
							</ScrollView>
						</Glass>
					</Animated.View>
				</KeyboardAvoidingView>
			</GestureHandlerRootView>
		</Modal>
	);
}
