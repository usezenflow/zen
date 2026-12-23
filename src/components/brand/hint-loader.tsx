import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { SpinKoi } from "@/components/brand/spin-koi";
import { T } from "@/components/home/t";
import { Glass } from "@/components/ui/glass";
import { Aurora } from "@/components/ui/glass-kit";
import { useLanguage } from "@/hooks/use-language";
import { type Hint, nextHint } from "@/lib/hints";
import { t } from "@/lib/i18n";
import { LEAVE, useReducedMotion } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** One tip per bar: each bar fills over this long. */
const HINT_MS = 4000;
const BARS = 3;
/** Bar fill under Reduce Motion, where the bar holds still. */
const REST_FILL = 0.55;
const SEEN_KEY = "hints.seen";
const TITLE = {
	1: "Opening your calendar",
	2: "Planning your first week",
	3: "Reading your plan",
	4: "Reading your week",
} as const;

function readSeen(raw: string | null): string[] {
	try {
		const value: unknown = JSON.parse(raw ?? "[]");
		return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
	} catch {
		return [];
	}
}

/** Full-screen wait with rotating tips. `onDone` fires as soon as `ready` is true. */
export function HintLoader({
	ready,
	stage,
	onDone,
}: {
	ready: boolean;
	/** 1 after login, before onboarding or home; 2 after onboarding, before home; 3 chat reading; 4 replan reading. */
	stage: 1 | 2 | 3 | 4;
	onDone: () => void;
}) {
	useLanguage();
	const { isDarkColorScheme } = useColorScheme();
	const reduceMotion = useReducedMotion();
	const seen = useRef<string[]>([]);
	const [tip, setTip] = useState<Hint | null>(null);
	const [step, setStep] = useState(0);

	const pick = useCallback(() => {
		const next = nextHint(seen.current);
		seen.current = next.seen;
		AsyncStorage.setItem(SEEN_KEY, JSON.stringify(next.seen)).catch(() => {});
		setTip(next.hint);
	}, []);

	useEffect(() => {
		let alive = true;
		AsyncStorage.getItem(SEEN_KEY)
			.catch(() => null)
			.then((raw) => {
				if (!alive) return;
				seen.current = readSeen(raw);
				pick();
			});
		return () => {
			alive = false;
		};
	}, [pick]);

	// Each tip owns one bar: it fills, then the next unseen tip replaces it.
	useEffect(() => {
		if (!tip) return;
		const id = setTimeout(() => {
			setStep((s) => s + 1);
			pick();
		}, HINT_MS);
		return () => clearTimeout(id);
	}, [tip, pick]);

	useEffect(() => {
		if (ready) onDone();
	}, [ready, onDone]);

	const current = step % BARS;
	const track = token(isDarkColorScheme, "line");
	const bar = token(isDarkColorScheme, "bar");

	return (
		<Animated.View exiting={LEAVE} style={[StyleSheet.absoluteFill, { backgroundColor: token(isDarkColorScheme, "background") }]}>
			<Aurora />
			<View className="flex-1 items-center justify-center gap-6 px-8">
				<SpinKoi size={72} />
				<T v="t2" className="text-center">
					{t(TITLE[stage])}
				</T>
				<Glass radius={28} style={styles.card}>
					<T v="meta">{t("Tip")}</T>
					<T style={styles.tip}>{tip ? t(tip.text) : ""}</T>
					<View className="mt-3 flex-row gap-1.5">
						{Array.from({ length: BARS }, (_, k) => {
							const done = k < current;
							const now = k === current;
							return (
								<View key={k} style={[styles.bar, { backgroundColor: track }]}>
									{done && <View style={[StyleSheet.absoluteFill, { backgroundColor: bar }]} />}
									{now && tip && <BarFill key={step} reduceMotion={reduceMotion} color={bar} />}
								</View>
							);
						})}
					</View>
				</Glass>
			</View>
		</Animated.View>
	);
}

/** The live bar of one tip. Remounted per tip (key), so it starts at 0 and never shows the last tip's full fill. */
function BarFill({ reduceMotion, color }: { reduceMotion: boolean; color: string }) {
	const fill = useSharedValue(0);
	useEffect(() => {
		if (!reduceMotion) fill.value = withTiming(1, { duration: HINT_MS, easing: Easing.linear });
	}, [reduceMotion, fill]);
	const style = useAnimatedStyle(() => ({
		transform: [{ scaleX: reduceMotion ? REST_FILL : fill.value }],
	}));
	return <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color, transformOrigin: "left" }, style]} />;
}

const styles = StyleSheet.create({
	card: { width: "100%", maxWidth: 300, padding: 20, gap: 4 },
	/** Two lines, so the card holds its height from tip to tip. */
	tip: { minHeight: 48 },
	bar: { flex: 1, height: 4, borderRadius: 3, overflow: "hidden" },
});
