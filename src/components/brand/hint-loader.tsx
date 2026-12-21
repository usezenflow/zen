import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { SpinKoi } from "@/components/brand/spin-koi";
import { Glass } from "@/components/ui/glass";
import { Aurora } from "@/components/ui/glass-kit";
import { Text } from "@/components/ui/text";
import { useLanguage } from "@/hooks/use-language";
import { type Hint, nextHint } from "@/lib/hints";
import { t } from "@/lib/i18n";
import { useReducedMotion } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** One tip per bar: each bar fills over this long, and the screen holds for at least one. */
export const HINT_MS = 4000;
/** Shortest time the loader stays up: half of the first bar. */
const MIN_SHOW_MS = HINT_MS / 2;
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

/**
 * Full-screen wait with rotating tips. `onDone` fires once `ready` is true and
 * `MIN_SHOW_MS` has passed, so a fast load still shows the start of a tip.
 */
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
	const [firstBarDone, setFirstBarDone] = useState(false);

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

	// The loader may close once half of the first bar has shown.
	const hasTip = tip !== null;
	useEffect(() => {
		if (!hasTip) return;
		const id = setTimeout(() => setFirstBarDone(true), MIN_SHOW_MS);
		return () => clearTimeout(id);
	}, [hasTip]);

	useEffect(() => {
		if (ready && firstBarDone) onDone();
	}, [ready, firstBarDone, onDone]);

	const current = step % BARS;
	const track = token(isDarkColorScheme, "line");
	const bar = token(isDarkColorScheme, "bar");

	return (
		<View style={StyleSheet.absoluteFill} className="bg-background">
			<Aurora />
			<View className="flex-1 items-center justify-center gap-6 px-8">
				<SpinKoi size={72} />
				<Text className="text-center font-semibold" style={styles.title}>
					{t(TITLE[stage])}
				</Text>
				<Glass radius={26} style={styles.card}>
					<View className="flex-row items-center gap-2">
						<View style={[styles.dot, { backgroundColor: bar }]} />
						<Text className="font-semibold" style={styles.label}>
							{t("Tip")}
						</Text>
					</View>
					<Text className="font-semibold" style={styles.tip}>
						{tip ? t(tip.text) : ""}
					</Text>
					<View className="flex-row gap-1.5">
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
		</View>
	);
}

/** The live bar of one tip. Remounted per tip (key), so it starts at 0 and never shows the last tip's full fill. */
function BarFill({ reduceMotion, color }: { reduceMotion: boolean; color: string }) {
	const fill = useSharedValue(0);
	useEffect(() => {
		if (!reduceMotion) fill.value = withTiming(1, { duration: HINT_MS, easing: Easing.linear });
	}, [reduceMotion, fill]);
	const style = useAnimatedStyle(() => ({
		width: `${(reduceMotion ? REST_FILL : fill.value) * 100}%`,
	}));
	return <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color }, style]} />;
}

/** Covers a screen with the hint loader while `busy`; a wait that ends keeps it up until half of its first bar has shown. */
export function HintWait({ busy, stage }: { busy: boolean; stage: 3 | 4 }) {
	const [up, setUp] = useState(false);
	useEffect(() => {
		if (busy) setUp(true);
	}, [busy]);
	return busy || up ? <HintLoader ready={!busy} stage={stage} onDone={() => setUp(false)} /> : null;
}

const styles = StyleSheet.create({
	title: { fontSize: 24, lineHeight: 29, letterSpacing: -0.24 },
	card: { width: "100%", maxWidth: 300, padding: 18, gap: 8 },
	dot: { width: 8, height: 8, borderRadius: 4 },
	label: { fontSize: 15, letterSpacing: -0.07 },
	tip: { fontSize: 17, lineHeight: 23, letterSpacing: -0.17, marginVertical: 8 },
	bar: { flex: 1, height: 4, borderRadius: 3, overflow: "hidden" },
});
