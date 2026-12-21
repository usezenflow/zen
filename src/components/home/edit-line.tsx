import { EDIT_TEXT_MAX } from "@/shared";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, TextInput, useWindowDimensions, View } from "react-native";
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { T } from "@/components/home/t";
import { UiIcon } from "@/components/Icons";
import { Glass } from "@/components/ui/glass";
import { Spinner } from "@/components/ui/spinner";
import { useDictation } from "@/hooks/use-dictation";
import { t } from "@/lib/i18n";
import { useReducedMotion } from "@/lib/motion";
import { token, toRgba } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

const noop = () => {};
const HINT_MS = 2400;
/** Bar heights of the held mic's wave: mockups/ui.js `wave` at 0.2. */
const BARS = [8, 14, 22, 16, 24, 12, 19, 10, 17, 23, 13, 9];

function Bar({ i, h, clock, reduce, color }: { i: number; h: number; clock: { value: number }; reduce: boolean; color: string }) {
	const style = useAnimatedStyle(() => ({ height: reduce ? h : h * (0.35 + 0.65 * (0.5 - 0.5 * Math.cos(2 * Math.PI * (clock.value + i * 0.072)))) }));
	return <Animated.View style={[{ width: 3, borderRadius: 2, backgroundColor: color, opacity: i % 2 ? 0.4 : 1 }, style]} />;
}

/** The held mic: a small wave, then the words as they are heard (mockups `.field.on .hint`). */
function Heard({ words }: { words: string }) {
	const dark = useColorScheme().isDarkColorScheme;
	const reduce = !!useReducedMotion();
	const clock = useSharedValue(0);
	useEffect(() => {
		if (!reduce) clock.value = withRepeat(withTiming(1, { duration: 1800, easing: Easing.linear }), -1);
	}, [reduce, clock]);
	const ink = token(dark, "foreground");
	return (
		<View
			testID="edit.heard"
			pointerEvents="none"
			style={{ position: "absolute", left: 0, right: 0, height: 56, flexDirection: "row", alignItems: "center", gap: 10 }}
		>
			<View style={{ height: 56, flexDirection: "row", alignItems: "center", gap: 3 }}>
				{BARS.map((h, i) => (
					<Bar key={i} i={i} h={h} clock={clock} reduce={reduce} color={ink} />
				))}
			</View>
			<T size={19} lh={26.6} numberOfLines={1} style={{ flex: 1, color: ink }}>
				{words}
			</T>
		</View>
	);
}

/**
 * The line of the item sheet: typed words or a held mic. While it is empty, short examples rise into it one after another.
 * Once it has words, a send arrow takes the mic's place (mockups/ui.css `.field.cmd .send`).
 * `onSubmit` takes the words and where they came from.
 */
export function EditLine({
	value,
	hints,
	tz,
	onType,
	onSubmit,
	busy = false,
}: {
	value: string;
	hints: string[];
	tz: string;
	/** A new number moves the cursor into the line. */
	onType: (text: string, source: "typed" | "voice") => void;
	onSubmit: (text: string, source: "typed" | "voice") => void;
	/** A line is being read: the arrow, Enter and the mic wait. */
	busy?: boolean;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const reduce = useReducedMotion();
	const { height } = useWindowDimensions();
	const [focus, setFocus] = useState(false);
	const [n, setN] = useState(0);
	const draft = useRef("");
	draft.current = value;
	const { micHold, micRelease, listening } = useDictation({
		draftRef: draft,
		setDraft: (text) => {
			draft.current = text;
			onType(text, "voice");
		},
		setTyping: noop,
		setDenied: noop,
		setFailed: noop,
		tz,
		onSpoken: (text) => onSubmit(text, "voice"),
		onNoMatch: noop,
	});
	const idle = !value && !listening;
	useEffect(() => {
		if (!idle || hints.length < 2) return;
		const id = setInterval(() => setN((i) => i + 1), HINT_MS);
		return () => clearInterval(id);
	}, [idle, hints.length]);
	const bar = token(dark, "bar");
	const hint = hints[n % Math.max(1, hints.length)];

	return (
		<View style={{ marginTop: 12 }}>
			<Glass radius={32} style={{ flexDirection: "row", alignItems: "flex-end", gap: 12, minHeight: 64, paddingVertical: 4, paddingLeft: 22, paddingRight: 7 }}>
				<View style={{ flex: 1, minWidth: 0 }}>
					<TextInput
						testID="edit.line"
						accessibilityLabel={t("Type to edit")}
						value={value}
						maxLength={EDIT_TEXT_MAX}
						editable={!busy}
						onChangeText={(text) => onType(text, "typed")}
						onFocus={() => setFocus(true)}
						onBlur={() => setFocus(false)}
						multiline
						textAlignVertical="top"
						onKeyPress={(e) => {
							const k = e.nativeEvent as unknown as KeyboardEvent;
							if (Platform.OS !== "web" || k.key !== "Enter" || k.shiftKey) return;
							e.preventDefault();
							if (value.trim() && !busy) onSubmit(value, "typed");
						}}
						autoCorrect={false}
						cursorColor={bar}
						selectionColor={bar}
						style={[
							{
								minHeight: 56,
								maxHeight: height * 0.5,
								paddingTop: 15,
								paddingBottom: 16,
								fontFamily: "Geist-Medium",
								fontSize: 19,
								lineHeight: 25,
								color: token(dark, "foreground"),
								opacity: listening ? 0 : 1,
							},
							{ outlineStyle: "none" } as never,
						]}
					/>
					{idle && hint ? (
						<Animated.Text
							key={hint}
							testID="edit.hint"
							entering={reduce ? undefined : FadeInDown.duration(320)}
							pointerEvents="none"
							numberOfLines={1}
							style={{
								position: "absolute",
								top: 15,
								left: 0,
								right: 0,
								fontFamily: "Geist-Medium",
								fontSize: 19,
								lineHeight: 25,
								color: token(dark, "mutedForeground"),
							}}
						>
							{hint}
						</Animated.Text>
					) : null}
					{listening ? <Heard words={value} /> : null}
				</View>
				{(value.trim() || busy) && !listening ? (
					<Pressable
						testID="edit.send"
						accessibilityRole="button"
						accessibilityLabel={t("Send")}
						onPress={() => onSubmit(value, "typed")}
						disabled={busy}
						accessibilityState={{ disabled: busy, busy }}
						style={{
							width: 48,
							height: 48,
							borderRadius: 24,
							alignItems: "center",
							justifyContent: "center",
							marginBottom: 4,
							backgroundColor: token(dark, "primary"),
						}}
					>
						{busy ? (
							<Spinner size={22} tone="onPrimary" testID="edit.spinner" />
						) : (
							<UiIcon name="up" size={26} strokeWidth={2} color={token(dark, "primaryForeground")} />
						)}
					</Pressable>
				) : (
					<Pressable
						testID="edit.mic"
						accessibilityRole="button"
						accessibilityLabel={t("Speak")}
						onPressIn={micHold}
						onPressOut={micRelease}
						style={[
							{
								width: 48,
								height: 48,
								borderRadius: 24,
								alignItems: "center",
								justifyContent: "center",
								marginBottom: 4,
								backgroundColor: token(dark, "mint"),
							},
							listening ? { boxShadow: `0 0 0 6px ${toRgba([token(dark, "mint"), 0.35])}` } : null,
						]}
					>
						<UiIcon name="mic" size={26} color={token(dark, "mintForeground")} />
					</Pressable>
				)}
			</Glass>
			{focus ? (
				<View
					pointerEvents="none"
					style={{ position: "absolute", top: -5, left: -5, right: -5, bottom: -5, borderRadius: 37, borderWidth: 3, borderColor: bar }}
				/>
			) : null}
		</View>
	);
}
