import { UI, type Urgency } from "@/core";

/** Tail gradient, right to left: the kind's tone fading out, or the mint urgent wash. */
export function tailGradient(
	tone: string,
	urgency: Urgency,
	dark: boolean,
): { colors: [string, string, ...string[]]; locations: [number, number, ...number[]] } {
	if (urgency === "none") return { colors: [`${tone}${dark ? "57" : "3D"}`, `${tone}00`], locations: [0, 1] };
	const hot = urgency === "hot";
	const [a, b] = dark ? (hot ? ["80", "29"] : ["5C", "1A"]) : hot ? ["6B", "24"] : ["4D", "1A"];
	return { colors: [`#86EF8B${a}`, `#A5F0A9${b}`, "#A5F0A900"], locations: [0, 0.55, 1] };
}

/** Mint border and shadow for an urgent row; `hot` glows stronger than `soon`. Null when not urgent. */
export function urgencyRing(urgency: Urgency): { borderColor: string; shadowColor: string; shadowOpacity: number; shadowRadius: number } | null {
	if (urgency === "none") return null;
	const hot = urgency === "hot";
	return {
		borderColor: hot ? "#86EF8BB3" : "#86EF8B59",
		shadowColor: UI.light.mint,
		shadowOpacity: hot ? 0.55 : 0.25,
		shadowRadius: hot ? 14 : 8,
	};
}
