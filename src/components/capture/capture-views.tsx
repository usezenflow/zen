import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import Animated, { Easing, type SharedValue, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { T } from "@/components/home/t";
import { UiIcon } from "@/components/Icons";
import { useReducedMotion } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** Ink, paper and muted text of the capture layers, from the palette tokens. */
export function usePalette() {
	const dark = useColorScheme().isDarkColorScheme;
	return { dark, ink: token(dark, "foreground"), paper: token(dark, "background"), muted: token(dark, "mutedForeground"), edge: token(dark, "line") };
}

/** The mic: one mint disc with the ink glyph. Tap to start, hold to speak. */
export function MicSun({ size = 80, label, onPressIn, onPressOut }: { size?: number; label: string; onPressIn: () => void; onPressOut: () => void }) {
	const { dark } = usePalette();
	return (
		<View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: token(dark, "mint") }}>
			<Pressable
				testID="capture-mic"
				accessibilityRole="button"
				accessibilityLabel={label}
				onPressIn={onPressIn}
				onPressOut={onPressOut}
				// A screen reader sends a click, not a press in and out.
				accessibilityActions={[{ name: "activate" }]}
				onAccessibilityAction={() => {
					onPressIn();
					onPressOut();
				}}
				style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
			>
				<UiIcon name="mic" size={Math.round(size * 0.45)} color={token(dark, "mintForeground")} strokeWidth={1.6} />
			</Pressable>
		</View>
	);
}

/** Bar heights of the wave, in px, from mockups/ui.js. */
const WAVE = [40, 70, 110, 80, 120, 60, 95, 50, 85, 115, 65, 45];
/** One rise and fall of a bar, and the delay between neighbours (0.13 s of a 1.8 s cycle). */
const CYCLE_MS = 1800;
const STEP = 0.072;

/** Twelve bars that rise and fall in turn; speaking, they follow the mic `level` (0 to 1). Still under Reduce Motion. */
export function Wave({ level }: { level: SharedValue<number> }) {
	const reduce = useReducedMotion();
	const clock = useSharedValue(0);
	const { dark } = usePalette();
	useEffect(() => {
		if (reduce) return;
		clock.value = withRepeat(withTiming(1, { duration: CYCLE_MS, easing: Easing.linear }), -1);
	}, [reduce, clock]);
	return (
		<View style={{ height: 120, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}>
			{WAVE.map((h, i) => (
				<WaveBar key={i} i={i} h={h} clock={clock} level={level} color={token(dark, "bar")} reduce={!!reduce} />
			))}
		</View>
	);
}

function WaveBar({
	i,
	h,
	clock,
	level,
	color,
	reduce,
}: {
	i: number;
	h: number;
	clock: SharedValue<number>;
	level: SharedValue<number>;
	color: string;
	reduce: boolean;
}) {
	const style = useAnimatedStyle(() => {
		const idle = 0.35 + 0.65 * (0.5 - 0.5 * Math.cos(2 * Math.PI * (clock.value + i * STEP)));
		const scale = level.value > 0.05 ? 0.35 + 0.65 * Math.min(1, level.value) : reduce ? 1 : idle;
		return { transform: [{ scaleY: scale }] };
	});
	return <Animated.View style={[{ width: 6, height: h, borderRadius: 3, backgroundColor: color, opacity: i % 2 ? 0.4 : 1 }, style]} />;
}

const BAND_H = 130;

/** The band that sweeps the photo while it is read; parked mid-frame under Reduce Motion. */
function SweepBand({ ink, height }: { ink: string; height: number }) {
	const reduce = useReducedMotion();
	const y = useSharedValue(-BAND_H);
	useEffect(() => {
		if (reduce) {
			y.value = height * 0.4;
			return;
		}
		y.value = -BAND_H;
		y.value = withRepeat(withTiming(height, { duration: 2400, easing: Easing.inOut(Easing.quad) }), -1);
	}, [reduce, y, height]);
	const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
	return (
		<Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, right: 0, height: BAND_H }, style]}>
			<LinearGradient colors={["transparent", `${ink}0D`, `${ink}2E`, "transparent"]} locations={[0, 0.7, 0.98, 1]} style={StyleSheet.absoluteFill} />
		</Animated.View>
	);
}

/** The photo being read, filling the room, tilted -1 degree in a 24 pt frame, under the sweeping band. */
export function PhotoCard({ uri }: { uri?: string }) {
	const { ink, edge } = usePalette();
	const [h, setH] = useState(0);
	return (
		<View
			onLayout={(e) => setH(e.nativeEvent.layout.height)}
			style={{
				flex: 1,
				marginTop: 16,
				marginHorizontal: 4,
				borderRadius: 24,
				overflow: "hidden",
				borderWidth: StyleSheet.hairlineWidth,
				borderColor: edge,
				transform: [{ rotate: "-1deg" }],
			}}
		>
			{uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
			{h ? <SweepBand ink={ink} height={h} /> : null}
		</View>
	);
}

/** Offline: an icon and one short line, not an error. */
export function OfflineLine({ text, testID }: { text: string; testID?: string }) {
	const { muted } = usePalette();
	return (
		<View testID={testID} className="flex-row items-center gap-3 px-1">
			<UiIcon name="offline" size={22} color={muted} />
			<T v="meta" className="flex-1">
				{text}
			</T>
		</View>
	);
}
