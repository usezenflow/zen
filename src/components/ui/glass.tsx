import { BlurView } from "expo-blur";
import type { ComponentProps, ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** Opaque stand-in for the blur on Android, which has none: the floating token at 96%. */
const opaque = (dark: boolean) => token(dark, "glassFloating").replace(/[\d.]+\)$/, "0.96)");

/** `--shadow` of mockups/ui.css. A card has none in dark. */
const SHADOW = "0px 1px 2px rgba(28, 27, 25, 0.05), 0px 10px 28px -12px rgba(28, 27, 25, 0.13)";
/** Floating chrome sits higher: a larger, softer cast and hardly any contact shadow. */
const FLOATING_SHADOW = {
	light: "0px 2px 6px rgba(28, 27, 25, 0.03), 0px 16px 48px -8px rgba(28, 27, 25, 0.2)",
	dark: "0px 16px 48px -8px rgba(0, 0, 0, 0.6)",
};

/**
 * Glass, two levels. Surface (default): a translucent fill, 1 px edge, soft ink shadow in light.
 * Anything drawn behind a card shows through it. Floating (`clear`): lighter than a card, over a blur on iOS,
 * with a larger shadow; Android gets a near-opaque fill instead.
 *
 * The edge is a real border, so it adds to the padding the way it does in the mockup's CSS.
 */
export function Glass({
	radius,
	intensity = 45,
	clear = false,
	tint,
	className,
	style,
	children,
}: {
	radius: number;
	intensity?: number;
	/** Floating chrome: tab bar and toasts. */
	clear?: boolean;
	/** Surface fill override, e.g. a sheet's near-opaque page colour. */
	tint?: string;
	className?: string;
	style?: ComponentProps<typeof View>["style"];
	children?: ReactNode;
}) {
	const { isDarkColorScheme } = useColorScheme();
	const scheme = isDarkColorScheme ? "dark" : "light";
	const fill = clear
		? Platform.OS === "android"
			? opaque(isDarkColorScheme)
			: token(isDarkColorScheme, "glassFloating")
		: (tint ?? token(isDarkColorScheme, "glass"));

	return (
		<View
			className={className}
			style={[
				{ borderRadius: radius, backgroundColor: fill, borderWidth: 1, borderColor: token(isDarkColorScheme, "glassEdge") },
				clear ? { boxShadow: FLOATING_SHADOW[scheme] } : isDarkColorScheme ? null : { boxShadow: SHADOW },
				style,
			]}
		>
			{clear && Platform.OS !== "android" ? (
				<View
					pointerEvents="none"
					style={[
						StyleSheet.absoluteFill,
						{ borderRadius: radius - 1, overflow: "hidden" },
						// `backdrop-filter` is web-only; iOS uses `BlurView`.
						Platform.OS === "web" ? ({ backdropFilter: "blur(24px) saturate(1.4)", WebkitBackdropFilter: "blur(24px) saturate(1.4)" } as object) : null,
					]}
				>
					{Platform.OS === "ios" ? <BlurView intensity={intensity} tint={scheme} style={StyleSheet.absoluteFill} /> : null}
				</View>
			) : null}
			{children}
		</View>
	);
}
