import type { ComponentProps } from "react";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";

const WEIGHT = { regular: "", medium: "font-medium", semibold: "font-semibold", bold: "font-bold", extrabold: "font-extrabold" } as const;

type Style = { size: number; lh: number; w: keyof typeof WEIGHT; ls?: number; className?: string };

/** Type styles of mockups/ui.css: `.t1`, `.t2`, `.t3`, the body text and `.meta`. */
const STYLE = {
	t1: { size: 34, lh: 39.1, w: "semibold", ls: -0.68 },
	t2: { size: 24, lh: 28.8, w: "semibold", ls: -0.24 },
	t3: { size: 19, lh: 24.7, w: "medium" },
	body: { size: 17, lh: 22, w: "medium" },
	meta: { size: 15, lh: 19, w: "medium", className: "text-muted-foreground" },
} as const satisfies Record<string, Style>;

/**
 * Text at the mockup's exact size, in points, never scaled: a named style `v`, with `size`, `lh`, `w` and `ls`
 * to override it. Without a line height, a custom size takes 1.3 below 18 pt and 1.4 above.
 */
export function T({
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
			style={[{ fontSize: size ?? base.size, lineHeight: lh ?? (size ? size * (size < 18 ? 1.3 : 1.4) : base.lh), letterSpacing: ls ?? base.ls ?? 0 }, style]}
			{...rest}
		/>
	);
}
