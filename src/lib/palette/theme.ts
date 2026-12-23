import { UI, type UiToken } from "@/core";
import { NAV_THEME } from "@/lib/constants";

/** Token in RN form: `rgb(r g b / a)` becomes `rgba(r, g, b, a)`; hex passes through. */
const rn = (v: string) => v.replace(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/, "rgba($1, $2, $3, $4)");

const RN = { light: {}, dark: {} } as Record<"light" | "dark", Partial<Record<UiToken, string>>>;

/** A `UI` token for a scheme, in RN form; converted once, as every row asks for several. */
export const token = (dark: boolean, key: UiToken) => {
	const scheme = dark ? "dark" : "light";
	return (RN[scheme][key] ??= rn(UI[scheme][key]));
};

/** Colours the mockups use for RN style props. Tokens come from `@zenflow/core` `UI`. */
export function paletteColors(dark: boolean) {
	const t = UI[dark ? "dark" : "light"];
	return {
		orange: NAV_THEME[dark ? "dark" : "light"].primary,
		yellow: t.mint,
		ink: t.foreground,
		/** Late and overdue as ink on glass (session sheet, mockups/session-sheet.html). */
		late: t.kindDanger,
		/** Secondary text and icons. */
		mutedInk: t.mutedForeground,
		/** Success fills, bars, icons and text. */
		success: t.success,
		ring: t.ring,
		glassEdge: rn(t.glassEdge),
		glassGlow: t.foreground,
		dimGlass: rn(t.dim),
		/** The lens fill as hex, for fades that end transparent. */
		lensSolid: dark ? "#2C211A" : "#FFFDFA",
		lens: dark ? "rgba(44,33,26,0.96)" : "rgba(255,253,250,0.95)",
		lensEdge: dark ? "rgba(255,200,160,0.2)" : "rgba(255,255,255,0.85)",
		surface: [t.card, t.card] as const,
		grid: dark ? "rgba(160,150,138,0.22)" : "rgba(111,102,91,0.22)",
		/** Solid fills of the mockup: well and hair. */
		well: rn(t.btn),
		hair: rn(t.line),
		/** Dial ticks: quarter hours and hours. */
		dialTick: dark ? "rgba(245,239,230,0.25)" : "rgba(28,27,25,0.25)",
		dialHour: dark ? "rgba(245,239,230,0.45)" : "rgba(28,27,25,0.45)",
		/** Accent text: orange on dark, ink on light. */
		accentText: dark ? NAV_THEME.dark.primary : t.foreground,
		amberText: dark ? "#F6B915" : "#8A5A00",
		/** Info blue as text on cards, for the hints under a picker. */
		infoText: dark ? "#9DB8FF" : "#2F5BD6",
		/** Success as text on cards. */
		successText: t.mintInk,
		kindStudy: t.kindStudy,
	};
}

/** `#rrggbb` mixed with white, `share` of the colour kept: CSS color-mix(in srgb, hex share, white). */
export const mixWhite = (hex: string, share: number) => {
	const n = parseInt(hex.slice(1, 7), 16);
	const mix = (v: number) => Math.round(v * share + 255 * (1 - share));
	return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
};

export const tint = (hex: string, alpha = 0.2) =>
	`${hex}${Math.round(alpha * 255)
		.toString(16)
		.padStart(2, "0")}`;

/** The conic ring of the mockups' `.pill2`, `.fp` and `.hit`: turns through these stops. */
export const CONIC_RING = ["#86EF8B", "#A5F0A9", "#5FD966", "#A5F0A9", "#86EF8B"] as const;

type Tint = readonly [string, number];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const toRgba = ([hex, a]: Tint) => `rgba(${rgb(hex).join(",")},${a})`;

/** Solid colour of a translucent tint laid over an opaque one. */
export const over = ([hex, a]: Tint, under: string) => {
	const bg = rgb(under);
	return `#${rgb(hex)
		.map((v, i) =>
			Math.round(v * a + bg[i] * (1 - a))
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`;
};
