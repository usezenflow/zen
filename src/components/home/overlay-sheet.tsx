import { BlurView } from "expo-blur";
import { type ReactNode, useEffect, useRef } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Glass } from "@/components/ui/glass";
import { t } from "@/lib/i18n";
import { DURATION, EASE_OUT, SPRING, springTo, timeTo, useReducedMotion } from "@/lib/motion";
import { token, toRgba } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

const CLOSE_DISTANCE = 100;
const CLOSE_VELOCITY = 800;

/**
 * A sheet docked to the bottom over a dim scrim, above everything including the tab bar and keyboard
 * (mockups/ui.css `.dim` and `.sheet`). Its own window, so the tabs cannot cover it.
 * Slides up, drags down from the grabber; every dismissal animates out, then calls `onClose` once.
 */
export function OverlaySheet({
	onClose,
	soft = false,
	children,
}: {
	onClose: () => void /** Lighter scrim: 62% page colour, blur 6. The sheet is edited, not read. */;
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
	const finish = () => close.current();

	useEffect(() => {
		show.value = timeTo(1, reduce);
		if (!reduce) ty.value = springTo(0, false, SPRING.flow);
	}, [reduce, show, ty]);

	function dismiss() {
		"worklet";
		if (closing.value) return;
		closing.value = true;
		if (reduce) show.value = withTiming(0, { duration: DURATION.fast }, (done) => done && runOnJS(finish)());
		else ty.value = withTiming(height, { duration: DURATION.base, easing: EASE_OUT }, (done) => done && runOnJS(finish)());
	}

	const pan = Gesture.Pan()
		.enabled(!reduce)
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
		<Modal transparent animationType="none" statusBarTranslucent onRequestClose={() => dismiss()}>
			<GestureHandlerRootView style={{ flex: 1 }}>
				<KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "flex-end" }}>
					<Animated.View style={[StyleSheet.absoluteFill, scrim]}>
						<Pressable accessibilityRole="button" accessibilityLabel={t("Close")} onPress={() => dismiss()} style={StyleSheet.absoluteFill}>
							<BlurView intensity={soft ? 6 : 22} tint={dark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
							<View style={[StyleSheet.absoluteFill, { backgroundColor: soft ? toRgba([token(dark, "background"), 0.62]) : token(dark, "dim") }]} />
						</Pressable>
					</Animated.View>
					<Animated.View style={sheet}>
						<Glass
							radius={44}
							tint={toRgba([token(dark, "background"), 0.96])}
							style={{ marginHorizontal: 8, marginBottom: 8, maxHeight: Math.min(780, height - insets.top - 16), paddingTop: 12, paddingBottom: 26 }}
						>
							<GestureDetector gesture={pan}>
								{/* 44pt hit area from the sheet's top edge; the 5pt bar sits where `.grab` does. */}
								<View collapsable={false} style={{ height: 44, marginTop: -12, marginBottom: -13, zIndex: 1, alignItems: "center", paddingTop: 12 }}>
									<View className="h-[5px] w-11 rounded-full bg-line" />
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
