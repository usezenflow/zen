import { type ComponentProps, memo } from "react";
import { resolveGeistFontFamily, Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";

/** Two weights: one for reading, one to stand out. */
const WEIGHT = { medium: "font-medium", semibold: "font-semibold" } as const;

type Style = { size: number; lh: number; w: keyof typeof WEIGHT; ls?: number; className?: string };

/** The type scale, in whole points. `figure` is the one big number of a screen. */
const STYLE = {
	figure: { size: 44, lh: 48, w: "semibold", ls: -0.88 },
	t1: { size: 34, lh: 40, w: "semibold", ls: -0.68 },
	t2: { size: 24, lh: 30, w: "semibold", ls: -0.24 },
	t3: { size: 19, lh: 25, w: "medium" },
	body: { size: 17, lh: 24, w: "medium" },
	meta: { size: 15, lh: 21, w: "medium", className: "text-muted-foreground" },
} as const satisfies Record<string, Style>;

/** A named style for what cannot render `T`: a text input, an animated text. */
export function typeStyle(v: keyof typeof STYLE) {
	const { size, lh, w, ls }: Style = STYLE[v];
	return { fontFamily: resolveGeistFontFamily(WEIGHT[w]), fontSize: size, lineHeight: lh, letterSpacing: ls ?? 0 };
}

/**
 * Text at the mockup's exact size, in points, never scaled: a named style `v`, with `size`, `lh`, `w` and `ls`
 * to override it. Without a line height, a custom size takes 1.4 below 18 pt and 1.3 above.
 */
export const T = memo(function T({
	v = "body",
	size,
	lh,
	w,
	ls,
	className,
	style,
	...rest
}: { v?: keyof typeof STYLE; size?: number; lh?: number; w?: keyof typeof WEIGHT; ls?: number } & ComponentProps<typeof Text>) {
	const base: Style = STYLE[v];
	return (
		<Text
			className={cn(base.className, WEIGHT[w ?? base.w], className)}
			style={[{ fontSize: size ?? base.size, lineHeight: lh ?? (size ? size * (size < 18 ? 1.4 : 1.3) : base.lh), letterSpacing: ls ?? base.ls ?? 0 }, style]}
			{...rest}
		/>
	);
});
