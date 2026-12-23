import type { Outcomes } from "@/core";
import { useEffect, useRef } from "react";
import { Pressable, View } from "react-native";
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { type OverlaySheetHandle, OverlaySheet } from "@/components/home/overlay-sheet";
import { T } from "@/components/home/t";
import { X } from "@/components/Icons";
import { GlassButton } from "@/components/ui/glass-button";
import { Panel } from "@/components/ui/panel";
import { KIND_TOKENS, type Kind, TypeBadge } from "@/components/ui/type-badge";
import { t } from "@/lib/i18n";
import { useReducedMotion } from "@/lib/motion";
import { tint, token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

export type ClashPick = "split" | "par" | "late";
type Task = { id: string; title: string; kind: Kind; right: string };

const LOOP_MS = 3200;
/** Where the loop rests: the end frame of each picture. */
const REST = 0.6;
const BAR = { height: 8, borderRadius: 4, position: "absolute", top: 20 } as const;

/** A translated sentence with `{key}` drawn semibold. */
function Rich({ text, name, value, ink }: { text: string; name: string; value: string | number; ink?: string }) {
	const [head, tail = ""] = t(text, { [name]: "\u0001" }).split("\u0001");
	return (
		<>
			{head}
			<T v="meta" w="semibold" style={ink ? { color: ink } : undefined}>
				{value}
			</T>
			{tail}
		</>
	);
}

/** The 48 pt picture of a choice (mockups `.mv`): the split, stack and slide loops, 3.2 s. */
function Pic({ kind, a, b, still, dark }: { kind: ClashPick; a: Kind; b: Kind; still: boolean; dark: boolean }) {
	const p = useSharedValue(REST);
	useEffect(() => {
		if (still) {
			cancelAnimation(p);
			p.value = REST;
			return;
		}
		p.value = 0;
		p.value = withRepeat(withTiming(1, { duration: LOOP_MS, easing: Easing.linear }), -1);
		return () => cancelAnimation(p);
	}, [still, p]);
	const at = (stops: number[], out: number[]) => {
		"worklet";
		return interpolate(p.value, stops, out, "clamp");
	};
	const cut = useAnimatedStyle(() => ({ transform: [{ scaleX: at([0, 0.15, 0.45, 0.85, 1], [1, 1, 0, 0, 1]) }] }));
	const move = useAnimatedStyle(() => {
		if (kind === "split") {
			const s = [0, 0.25, 0.5, 0.85, 1];
			return { opacity: at(s, [0, 0, 1, 1, 0]), transform: [{ translateX: at(s, [-6, -6, 0, 0, -6]) }] };
		}
		if (kind === "par") return { transform: [{ translateX: at([0, 0.15, 0.45, 0.85, 1], [16, 16, 0, 0, 16]) }] };
		return { transform: [{ translateX: at([0, 0.15, 0.5, 0.85, 1], [0, 0, 14, 14, 0]) }] };
	});
	const ink = (k: Kind) => token(dark, KIND_TOKENS[k].ink);
	return (
		<View style={{ width: 48, height: 48, borderRadius: 24, overflow: "hidden", backgroundColor: token(dark, "background") }}>
			{kind === "split" ? (
				<>
					<View style={[BAR, { left: 8, width: 19, backgroundColor: ink(a) }]} />
					<Animated.View style={[BAR, { left: 20, width: 20, backgroundColor: ink(a), transformOrigin: "left" }, cut]} />
					<Animated.View style={[BAR, { left: 29, width: 11, backgroundColor: ink(b) }, move]} />
				</>
			) : kind === "par" ? (
				<>
					<View style={[BAR, { top: 14, left: 10, width: 28, backgroundColor: ink(a) }]} />
					<Animated.View style={[BAR, { top: 26, left: 10, width: 28, backgroundColor: ink(b) }, move]} />
				</>
			) : (
				<>
					<Svg width={48} height={48} style={{ position: "absolute" }}>
						<Path d="M30 10v28" stroke={token(dark, "kindExamInk")} strokeWidth={2} strokeLinecap="round" strokeDasharray="3 4" />
					</Svg>
					<Animated.View style={[BAR, { left: 8, width: 18, backgroundColor: ink(b) }, move]} />
				</>
			)}
		</View>
	);
}

function Choice({
	pick,
	label,
	look,
	disabled,
	pic,
	onPick,
	children,
}: {
	pick: ClashPick;
	label: string;
	look: "go" | "soft" | "late" | "off";
	disabled?: boolean;
	pic: React.ReactNode;
	onPick: (pick: ClashPick) => void;
	children: (ink: string) => React.ReactNode;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const exam = token(dark, "kindExamInk");
	const ink = { go: token(dark, "mintForeground"), soft: token(dark, "foreground"), late: exam, off: token(dark, "mutedForeground") }[look];
	const bg = { go: token(dark, "mint"), soft: token(dark, "btn"), late: tint(exam, 0.12), off: token(dark, "btn") }[look];
	return (
		<Pressable
			testID={`clash-${pick}`}
			accessibilityRole="button"
			accessibilityState={{ disabled: !!disabled }}
			disabled={disabled}
			onPress={() => onPick(pick)}
			style={{
				minHeight: 76,
				borderRadius: 28,
				backgroundColor: bg,
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				paddingVertical: 12,
				paddingLeft: 12,
				paddingRight: 20,
			}}
		>
			{pic}
			<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
				<T v="t3" style={{ color: ink }}>
					{label}
				</T>
				{children(ink)}
			</View>
		</Pressable>
	);
}

/** Urgent clash sheet (mockups/clash.js `clashSheet`): split the time, overlap them, or accept late. The caller formats `right` and `lateBy`. */
export function ClashSheet({
	tasks,
	out,
	fixed,
	lateTitle,
	lateBy,
	onPick,
	onClose,
}: {
	tasks: Task[];
	out: Outcomes;
	fixed: boolean;
	lateTitle: string;
	lateBy: string;
	onPick: (pick: ClashPick) => void;
	onClose: () => void;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const still = useReducedMotion();
	const sheet = useRef<OverlaySheetHandle>(null);
	const [a, b] = tasks;
	const lateKind = tasks.find((x) => x.id === out.late.id)?.kind ?? a.kind;
	const pic = (kind: ClashPick, disabled = false) => (
		<Pic kind={kind} a={kind === "late" ? lateKind : a.kind} b={kind === "late" ? lateKind : b.kind} still={still || disabled} dark={dark} />
	);
	const line = (text: string, ink: string) => (
		<T v="meta" style={{ color: ink }}>
			{text}
		</T>
	);
	const late = (
		<Choice key="late" pick="late" label={t("Accept late")} look="late" pic={pic("late")} onPick={onPick}>
			{(ink) => (
				<>
					<T v="meta" style={{ color: ink }}>
						{lateTitle}
					</T>
					<T v="meta" style={{ color: ink }}>
						<Rich text="{when} late" name="when" value={lateBy} ink={ink} />
					</T>
				</>
			)}
		</Choice>
	);
	const par = (
		<Choice key="par" pick="par" label={t("Overlap them")} look={out.cut ? "soft" : "go"} pic={pic("par")} onPick={onPick}>
			{(ink) => (
				<T v="meta" style={{ color: ink }}>
					<Rich text="{n} min overlap, each keeps its time" name="n" value={out.short} ink={ink} />
				</T>
			)}
		</Choice>
	);
	const split = (
		<Choice key="split" pick="split" label={t("Split the time")} look={out.cut ? "go" : "off"} disabled={!out.cut} pic={pic("split", !out.cut)} onPick={onPick}>
			{(ink) => line(t(out.cut ? "The sooner deadline gets more" : "One gets under 5 min"), ink)}
		</Choice>
	);
	const order = fixed ? [late, par] : out.cut ? [late, par, split] : [late, split, par];
	return (
		<OverlaySheet ref={sheet} soft onClose={onClose}>
			<View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
				<View style={{ flex: 1, minWidth: 0 }}>
					<T v="t2">{fixed ? t("Clashes with an urgent task") : t("{count} urgent tasks clash", { count: tasks.length })}</T>
					<T v="meta" style={{ marginTop: 8 }}>
						<Rich text="{n} min short. How to fit them?" name="n" value={out.short} ink={token(dark, "foreground")} />
					</T>
				</View>
				<GlassButton small icon={X} iconSize={22} accessibilityLabel={t("Back")} onPress={() => sheet.current?.dismiss()} />
			</View>
			<View style={{ marginTop: 12 }}>
				<Panel>
					{tasks.map((x) => (
						<View key={x.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingVertical: 10, paddingHorizontal: 16 }}>
							<TypeBadge kind={x.kind} size="mini" />
							<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
								<T>{x.title}</T>
								<T v="meta" style={{ fontVariant: ["tabular-nums"] }}>
									{x.right}
								</T>
							</View>
						</View>
					))}
				</Panel>
			</View>
			<View style={{ marginTop: 16, gap: 8 }}>{order}</View>
		</OverlaySheet>
	);
}
