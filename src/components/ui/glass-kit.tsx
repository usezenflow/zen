import MaskedViewNative from "@react-native-masked-view/masked-view";
import { UI } from "@/core";
import { LinearGradient } from "expo-linear-gradient";
import { type ComponentType, type ReactElement, type ReactNode, memo, useEffect } from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";
import { BrandGradient } from "@/components/ui/brand-gradient";
import { heroSurface } from "@/lib/brand-gradient";
import { useReducedMotion } from "@/lib/motion";
import { CONIC_RING, paletteColors, tint, token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** Hero fill: mint, the accent fill with ink text on it. */
export const HERO = ["#A2F5A6", UI.light.mint, "#6AE372"] as const;

/** SVG stops drop the alpha of their colour, so a glow is split into colour and opacity. */
const glowStop = (rgba: string) => {
	const [r, g, b, a] = rgba.match(/[\d.]+/g) as string[];
	return { stopColor: `rgb(${r}, ${g}, ${b})`, alpha: Number(a) };
};

/** The mockups' page background: a glow of radius 420 at the top left, one of 300 at 100% 45%, both gone at 68%. Never animated. */
export const Aurora = memo(function Aurora() {
	const dark = useColorScheme().isDarkColorScheme;
	const orb = (r: number, key: "glow1" | "glow2", place: ViewStyle) => {
		const { stopColor, alpha } = glowStop(token(dark, key));
		return (
			<Svg key={key} width={r * 2} height={r * 2} style={[{ position: "absolute" }, place]}>
				<Defs>
					<RadialGradient id={key} cx="50%" cy="50%" r="50%">
						<Stop offset="0" stopColor={stopColor} stopOpacity={alpha} />
						<Stop offset="0.68" stopColor={stopColor} stopOpacity={0} />
					</RadialGradient>
				</Defs>
				<Circle cx={r} cy={r} r={r} fill={`url(#${key})`} />
			</Svg>
		);
	};
	return (
		<View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
			{orb(420, "glow1", { left: -420, top: -420 })}
			{orb(300, "glow2", { right: -300, top: "45%", marginTop: -300 })}
		</View>
	);
});

/** The orange gradient pill or disc: primary buttons, send, count badges. Style overrides the shadow. */
export function HeroFill({ radius, children, style, flat = false }: { radius: number; children?: ReactNode; style?: StyleProp<ViewStyle>; flat?: boolean }) {
	const dark = useColorScheme().isDarkColorScheme;
	return (
		<View style={[{ borderRadius: radius }, heroSurface(dark), style]}>
			<BrandGradient radius={radius} shade={!flat} />
			{children}
		</View>
	);
}

/** Slowly turning orange, yellow and rose ring around a glass pill or card (the mockups' `.pill2` conic border). */
export function RingBorder({ radius, width = 3, children, style }: { radius: number; width?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
	const reduce = useReducedMotion();
	const turn = useSharedValue(0);
	useEffect(() => {
		if (reduce) return;
		turn.value = withRepeat(withTiming(1, { duration: 7000, easing: Easing.linear }), -1);
	}, [reduce, turn]);
	const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 360}deg` }] }));
	const c = paletteColors(useColorScheme().isDarkColorScheme);
	return (
		<View style={[{ borderRadius: radius + 4, padding: 4, backgroundColor: c.ring }, style]}>
			<View
				style={{
					borderRadius: radius,
					overflow: "hidden",
					padding: width,
					shadowColor: c.orange,
					shadowOpacity: 0.14,
					shadowRadius: 12,
					shadowOffset: { width: 0, height: 10 },
				}}
			>
				<Animated.View pointerEvents="none" style={[{ position: "absolute", left: "-50%", right: "-50%", top: "-300%", bottom: "-300%" }, spin]}>
					<LinearGradient colors={[...CONIC_RING]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
				</Animated.View>
				<View style={{ borderRadius: radius - width, overflow: "hidden" }}>{children}</View>
			</View>
		</View>
	);
}

// The package types its class component against an older React; cast it once.
export const MaskedView = MaskedViewNative as unknown as ComponentType<{
	style?: StyleProp<ViewStyle>;
	maskElement: ReactElement;
	pointerEvents?: "none";
	children?: ReactNode;
}>;

const RING = {
	orange: CONIC_RING,
	danger: ["#D6341F", "#FF7B72", "#FFC2BD", "#FF7B72", "#D6341F"],
	/** Yellow to orange to rose at 40%: a thin edge that blends into the screen. */
	glass: ["#86EF8B66", "#A5F0A966", "#5FD96666", "#A5F0A966", "#86EF8B66"],
} as const;

/**
 * The mockups' masked ring (.hit, .fp): a turning gradient that draws only the `width` edge, so the glass
 * inside stays clear. Put a `Glass` of the same `radius` inside.
 */
export function GlassRing({
	radius,
	width = 3,
	tone = "orange",
	children,
	style,
}: {
	radius: number;
	width?: number;
	tone?: "orange" | "danger" | "glass";
	children: ReactNode;
	style?: StyleProp<ViewStyle>;
}) {
	const reduce = useReducedMotion();
	const turn = useSharedValue(0);
	useEffect(() => {
		if (reduce) return;
		turn.value = withRepeat(withTiming(1, { duration: 8000, easing: Easing.linear }), -1);
	}, [reduce, turn]);
	const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 360}deg` }] }));
	const { isDarkColorScheme } = useColorScheme();
	const c = paletteColors(isDarkColorScheme);
	const glow = tone === "danger" ? "#D6341F" : c.orange;
	return (
		<View
			style={[
				{
					borderRadius: radius + 4,
					borderWidth: 3,
					borderColor: tone === "danger" ? tint(c.late, 0.05) : c.ring,
					shadowColor: glow,
					shadowOpacity: tone === "danger" ? 0.12 : 0.14,
					shadowRadius: 12,
					shadowOffset: { width: 0, height: 10 },
				},
				style,
			]}
		>
			<View style={{ borderRadius: radius }}>
				{children}
				<MaskedView
					pointerEvents="none"
					style={StyleSheet.absoluteFill}
					maskElement={<View style={{ flex: 1, borderRadius: radius, borderWidth: width, borderColor: "#000" }} />}
				>
					<Animated.View pointerEvents="none" style={[{ position: "absolute", left: "-50%", right: "-50%", top: "-300%", bottom: "-300%" }, spin]}>
						<LinearGradient colors={[...RING[tone]]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
					</Animated.View>
				</MaskedView>
			</View>
		</View>
	);
}
