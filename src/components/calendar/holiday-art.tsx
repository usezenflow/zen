import {
	HOLIDAY_ART,
	HOLIDAY_GLYPH,
	HOLIDAY_MOON_KIND,
	HOLIDAY_MOTION,
	HOLIDAY_PARTS,
	HOLIDAY_POS,
	HOLIDAY_SHAPE,
	type HolidayMotion,
	type HolidayShape,
} from "@/core";
import type { HolidayKind } from "@/shared";
import { LinearGradient } from "expo-linear-gradient";
import { type ComponentType, useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
	cancelAnimation,
	Easing,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withRepeat,
	withSequence,
	withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { FadeTitle } from "@/components/ui/fade-title";
import { Glass } from "@/components/ui/glass";
import { Text } from "@/components/ui/text";
import { particleFrame, particleTiming } from "@/lib/holiday-motion";
import { parseSvgMarkup } from "@/lib/holiday-svg";
import { t } from "@/lib/i18n";
import { useColorScheme } from "@/lib/useColorScheme";

const ELEMENT = { path: Path, circle: Circle, rect: Rect } as unknown as Record<string, ComponentType<{ key?: number } & Record<string, unknown>>>;
/** Particles sit this far past the tail's top or bottom edge when they fall or rise. */
const EDGE = -14;
/** Particle box, in points. */
const PARTICLE = 12;

/** The kind's outline glyph, 24 points by default: line art, no fill. */
export function HolidayGlyph({ kind, size = 24, stroke = 1.7, color }: { kind: HolidayKind; size?: number; stroke?: number; color: string }) {
	return (
		<Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
			{parseSvgMarkup(HOLIDAY_GLYPH[kind]).map((el, i) => {
				const Tag = ELEMENT[el.tag];
				return <Tag key={i} {...el.props} />;
			})}
		</Svg>
	);
}

/** One particle on a 10 grid, filled or stroked as its shape says. */
function ParticleShape({ shape, color }: { shape: HolidayShape; color: string }) {
	const { d, stroke } = HOLIDAY_SHAPE[shape];
	return (
		<Svg width={PARTICLE} height={PARTICLE} viewBox="0 0 10 10">
			<Path d={d} fill={stroke ? "none" : color} stroke={stroke ? color : undefined} strokeWidth={stroke} strokeLinecap="round" />
		</Svg>
	);
}

/** A particle drifting on its motion, from the mockup's keyframes; still at its slot under reduced motion. */
export function Particle({
	index,
	shape,
	color,
	reduce,
	motion = HOLIDAY_MOTION[shape],
}: {
	index: number;
	shape: HolidayShape;
	color: string;
	reduce: boolean;
	motion?: HolidayMotion;
}) {
	const [x, y] = HOLIDAY_POS[index];
	const { duration, phase } = particleTiming(index, shape, motion);
	const progress = useSharedValue(phase);

	useEffect(() => {
		if (reduce) {
			cancelAnimation(progress);
			return;
		}
		// Finish the first partial cycle, then repeat whole cycles from zero.
		progress.value = withSequence(
			withTiming(1, { duration: (1 - phase) * duration, easing: Easing.linear }),
			withRepeat(withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration, easing: Easing.linear })), -1, false),
		);
	}, [reduce, progress, phase, duration]);

	const motionStyle = useAnimatedStyle(() => {
		if (reduce) return { opacity: 1 };
		const f = particleFrame(motion, progress.value);
		return {
			opacity: f.opacity,
			transform: [{ translateX: f.x }, { translateY: f.y }, { rotate: `${f.rotate}deg` }, { scale: f.scale }],
		};
	});

	const place =
		motion === "fall"
			? { top: reduce ? "30%" : EDGE }
			: motion === "rise"
				? reduce
					? { bottom: "30%" as const }
					: { bottom: EDGE }
				: { top: `${y}%` as const };

	return (
		<Animated.View pointerEvents="none" style={[{ position: "absolute", left: `${x}%`, width: PARTICLE, height: PARTICLE }, place, motionStyle]}>
			<ParticleShape shape={shape} color={color} />
		</Animated.View>
	);
}

/** The moon disc behind the lantern particles: a radial glow that breathes. */
function Moon({ reduce }: { reduce: boolean }) {
	const pulse = useSharedValue(0);
	useEffect(() => {
		if (reduce) {
			cancelAnimation(pulse);
			return;
		}
		pulse.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.ease) }), -1, true);
	}, [reduce, pulse]);
	const style = useAnimatedStyle(() => (reduce ? { opacity: 1 } : { opacity: 0.75 + 0.25 * pulse.value, transform: [{ scale: 0.94 + 0.12 * pulse.value }] }));
	return (
		<Animated.View pointerEvents="none" style={[{ position: "absolute", left: "60%", top: 2, width: 40, height: 40 }, style]}>
			<Svg width={40} height={40} viewBox="0 0 40 40">
				<Defs>
					<RadialGradient id="holiday-moon" cx="0.42" cy="0.4" r="0.58" fx="0.42" fy="0.4">
						<Stop offset="0" stopColor="#FFFBEA" stopOpacity={1} />
						<Stop offset="0.43" stopColor="#FFFBEA" stopOpacity={1} />
						<Stop offset="0.6" stopColor="#FFE28C" stopOpacity={0.75} />
						<Stop offset="1" stopColor="#FFE28C" stopOpacity={0} />
					</RadialGradient>
				</Defs>
				<Circle cx={20} cy={20} r={20} fill="url(#holiday-moon)" />
			</Svg>
		</Animated.View>
	);
}

/** The right tail of a holiday row: the kind's tone fading leftward, with its particles drifting on it. */
export function HolidayTail({ kind }: { kind: HolidayKind }) {
	const dark = useColorScheme().isDarkColorScheme;
	const reduce = useReducedMotion();
	const art = HOLIDAY_ART[kind];
	const parts = HOLIDAY_PARTS[kind];
	return (
		<>
			<LinearGradient
				pointerEvents="none"
				colors={[`${art.tone}${dark ? "57" : "3D"}`, `${art.tone}00`]}
				start={{ x: 1, y: 0 }}
				end={{ x: 0, y: 0 }}
				style={styles.tail}
			/>
			<View pointerEvents="none" style={styles.tail}>
				{parts.map(([shape, color], i) => (
					<Particle key={i} index={i} shape={shape} color={color} reduce={!!reduce} />
				))}
				{kind === HOLIDAY_MOON_KIND ? <Moon reduce={!!reduce} /> : null}
			</View>
		</>
	);
}

/** A holiday as a row: glyph tile, title, kind label, the time column and the tail. */
export function HolidayRow({
	kind,
	title,
	time,
	past,
	onPress,
	testID,
}: {
	kind: HolidayKind;
	title: string;
	time: string;
	past?: boolean;
	onPress: () => void;
	testID?: string;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const art = HOLIDAY_ART[kind];
	const ink = dark ? art.inkDark : art.ink;
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole="button"
			accessibilityLabel={title}
			testID={testID}
			style={[styles.row, { opacity: past ? 0.6 : 1 }]}
			className="active:opacity-80"
		>
			<Glass radius={16} className="flex-row items-start gap-3 p-3">
				<LinearGradient
					pointerEvents="none"
					colors={[`${art.tone}21`, "transparent"]}
					start={{ x: 0, y: 0 }}
					end={{ x: 0.62, y: 0 }}
					style={StyleSheet.absoluteFill}
				/>
				<HolidayTail kind={kind} />
				<LinearGradient
					colors={[`${art.tone}57`, `${art.tone}${dark ? "1A" : "1F"}`]}
					style={[styles.tile, { borderColor: `${art.tone}47` }, kind === "TET" ? styles.tetTile : null]}
				>
					<HolidayGlyph kind={kind} color={ink} />
				</LinearGradient>
				<View className="min-w-0 flex-1">
					<FadeTitle className="text-[15px] font-semibold text-foreground" style={{ lineHeight: 19.5 }}>
						{title}
					</FadeTitle>
					<Text className="text-[12px] font-bold" style={{ color: ink }}>
						{t("All day")}
					</Text>
				</View>
				<Text className="text-[14px] font-bold text-foreground/80" style={{ fontVariant: ["tabular-nums"] }}>
					{time}
				</Text>
			</Glass>
		</Pressable>
	);
}

/** Placement note on a task that lands on a tier 2 or higher holiday. */
export function HolidayTag({ kind }: { kind: HolidayKind }) {
	const dark = useColorScheme().isDarkColorScheme;
	const art = HOLIDAY_ART[kind];
	return (
		<View style={[styles.tag, { backgroundColor: `${art.tone}29` }]}>
			<Text className="text-[11.5px] font-bold" style={{ color: dark ? art.inkDark : art.ink }}>
				{t("Only this day left before the deadline")}
			</Text>
		</View>
	);
}

const styles = StyleSheet.create({
	row: { overflow: "hidden" },
	tail: { position: "absolute", top: 0, bottom: 0, right: 0, width: "52%" },
	tile: { width: 36, height: 36, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
	tetTile: { shadowColor: "#F5B301", shadowOpacity: 0.8, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
	tag: { paddingLeft: 6, paddingRight: 8, paddingVertical: 1, borderRadius: 99, alignSelf: "flex-start" },
});

/** The tail's absolute box, shared with the title tail. */
export const tailStyle = styles.tail;
