import { UI } from "@/core";
import { paletteColors } from "@/lib/palette/theme";

/** The mint gradient of the profile avatar, reused by filled checkboxes. */
export const BRAND_GRADIENT = {
	light: ["#A2F5A6", UI.light.mint, "#6AE372"],
	dark: ["#A2F5A6", UI.light.mint, "#6AE372"],
} as const;

/** The mint pill fill: linear-gradient(140deg, mint -20%, mint 60%, deep mint 140%). Ink text on it. */
export const CTA_GRADIENT = {
	deg: 140,
	stops: [
		{ color: "#A2F5A6", at: -0.2 },
		{ color: UI.light.mint, at: 0.6 },
		{ color: "#6AE372", at: 1.4 },
	],
} as const;

/**
 * The lift of `.btn.pri`: a tinted drop shadow on the surface under the CTA fill. The fill itself is
 * clipped by `BrandGradient`, so the shadow must sit on a parent with no `overflow: hidden`.
 */
export function heroSurface(dark: boolean) {
	return {
		backgroundColor: CTA_GRADIENT.stops[1].color,
		shadowColor: paletteColors(dark).orange,
		shadowOpacity: 0.45,
		shadowRadius: 12,
		shadowOffset: { width: 0, height: 8 },
	} as const;
}

/**
 * LinearGradient props that reproduce the CSS gradient on a `width` x `height` box. CSS puts 0% and 100%
 * on the box corners, so the line is longer than the box when stops sit outside 0% to 100%.
 */
export function ctaGradient(width: number, height: number) {
	const { deg, stops } = CTA_GRADIENT;
	const from = stops[0].at;
	const to = stops[stops.length - 1].at;
	const rad = (deg * Math.PI) / 180;
	const dx = Math.sin(rad);
	const dy = -Math.cos(rad);
	const len = Math.abs(width * dx) + Math.abs(height * dy);
	const along = (pct: number) => (pct - 0.5) * len;
	const point = (pct: number) => ({
		x: 0.5 + (dx * along(pct)) / width,
		y: 0.5 + (dy * along(pct)) / height,
	});
	return {
		colors: stops.map((s) => s.color),
		locations: stops.map((s) => (s.at - from) / (to - from)),
		start: point(from),
		end: point(to),
	};
}
