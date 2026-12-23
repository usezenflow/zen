import * as React from "react";
import { Text as RNText, type StyleProp, StyleSheet, type TextStyle } from "react-native";
import * as Slot from "@/components/primitives/slot";
import type { SlottableTextProps, TextRef } from "@/components/primitives/types";
import { scaleType, trackingFor } from "@/lib/type-scale";
import { cn } from "@/lib/utils";

const FONT_WEIGHT_REGEX = /font-(thin|extralight|light|regular|normal|medium|semibold|bold|extrabold|black)/;
const FONT_MONO_REGEX = /font-mono/;

const TextClassContext = React.createContext<string | undefined>(undefined);
// Exact size and line height, applied after the scaled class size (for controls whose label size is fixed).
const TextSizeContext = React.createContext<TextStyle | undefined>(undefined);

// Resolves a Tailwind font-weight utility (e.g. "font-medium") to the actual
// Geist font file name, since native has no synthetic font-weight — every
// weight needs its own loaded font family. Exported so components that can't
// render through `Text` itself (e.g. `Animated.Text` from
// react-native-reanimated, which needs the raw RN component to accept
// animated styles) can still apply the correct Geist weight.
function resolveGeistFontFamily(className?: string) {
	if (!className) return "Geist";
	const classes = className.split(/\s+/);
	const isMono = classes.some((c) => c.match(FONT_MONO_REGEX));
	const fontWeightClass = classes.find((c) => c.match(FONT_WEIGHT_REGEX));

	if (isMono) {
		if (fontWeightClass) {
			const weight = fontWeightClass.split("-")[1];
			if (weight === "medium" || weight === "semibold" || weight === "bold" || weight === "extrabold") {
				return "GeistMono-Medium";
			}
		}
		return "GeistMono-Regular";
	}

	if (!fontWeightClass) return "Geist";
	const fontWeight = fontWeightClass.split("-")[1];
	let weight = "Geist";
	if (fontWeight === "thin") weight += "-Thin";
	if (fontWeight === "extralight") weight += "-ExtraLight";
	if (fontWeight === "light") weight += "-Light";
	if (fontWeight === "medium") weight += "-Medium";
	if (fontWeight === "semibold") weight += "-SemiBold";
	if (fontWeight === "bold") weight += "-Bold";
	if (fontWeight === "extrabold") weight += "-ExtraBold";
	if (fontWeight === "black") weight += "-Black";

	return weight;
}

// Companion to resolveGeistFontFamily: strips the font-weight utility so it
// isn't left for NativeWind to also turn into a (wrong, synthetic) fontWeight.
function stripFontWeightClass(className?: string) {
	return className
		?.split(/\s+/)
		.filter((c) => !c.match(FONT_WEIGHT_REGEX) && !c.match(FONT_MONO_REGEX))
		.join(" ");
}

/** Drops `undefined` entries: `{ color: undefined }` would override the class colour and fall back to black, unreadable in dark mode. */
function defined(style: StyleProp<TextStyle>) {
	const flat = StyleSheet.flatten(style);
	if (!flat) return flat;
	return Object.fromEntries(Object.entries(flat).filter(([, v]) => v !== undefined)) as TextStyle;
}

// Class strings are a small fixed set, so each is parsed once for the whole app, not once per text.
const resolved = new Map<string, { merged: string; font: TextStyle }>();
function resolveClasses(className?: string, textClass?: string) {
	const key = `${className ?? ""}\n${textClass ?? ""}`;
	let hit = resolved.get(key);
	if (!hit) {
		const merged = cn("text-base text-foreground web:select-text", stripFontWeightClass(textClass), stripFontWeightClass(className));
		// The element's own weight wins over the one a button sets for its label.
		const fontFamily = resolveGeistFontFamily(`${className ?? ""} ${textClass ?? ""}`);
		// Readability scale (lib/type-scale.ts), applied as inline style because
		// NativeWind can't compile a runtime-built class.
		const { fontSize, lineHeight } = scaleType(merged);
		hit = { merged, font: { fontFamily, fontSize, lineHeight, letterSpacing: trackingFor(fontSize, fontFamily, merged), fontVariant: ["tabular-nums"] } };
		resolved.set(key, hit);
	}
	return hit;
}

const Text = React.forwardRef<TextRef, SlottableTextProps>(({ className, asChild = false, style, ...props }, ref) => {
	const textClass = React.useContext(TextClassContext);
	const sizeOverride = React.useContext(TextSizeContext);
	const Component = asChild ? Slot.Text : RNText;

	const { merged, font } = resolveClasses(className, textClass);

	return (
		<Component
			className={merged}
			style={[
				font,
				sizeOverride,
				defined(style),
			]}
			ref={ref}
			{...props}
		/>
	);
});
Text.displayName = "Text";

export { resolveGeistFontFamily, stripFontWeightClass, Text, TextClassContext, TextSizeContext };
