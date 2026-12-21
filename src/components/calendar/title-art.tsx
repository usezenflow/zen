import { SESSION_TONES, SESSION_TYPE_TONE, TITLE_ART, TITLE_GLYPH, TITLE_PARTS, TYPE_PARTS, type Urgency } from "@/core";
import type { SessionType, TitleKind } from "@/shared";
import { LinearGradient } from "expo-linear-gradient";
import { type ComponentType } from "react";
import { View, type ViewStyle } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { Particle, tailStyle } from "@/components/calendar/holiday-art";
import { parseSvgMarkup } from "@/lib/holiday-svg";
import { t } from "@/lib/i18n";
import { tailGradient } from "@/lib/title-glow";
import { useColorScheme } from "@/lib/useColorScheme";

const ELEMENT = { path: Path, circle: Circle, rect: Rect } as unknown as Record<string, ComponentType<{ key?: number } & Record<string, unknown>>>;

/** A title kind's short label, from `title.kind.<KIND>` copy. */
export const titleKindLabel = (kind: TitleKind): string => t(`title.kind.${kind}`);

/** A title kind's outline glyph, 24 points by default: line art, no fill. */
export function TitleGlyph({ kind, size = 24, stroke = 1.7, color }: { kind: TitleKind; size?: number; stroke?: number; color: string }) {
	return (
		<Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
			{parseSvgMarkup(TITLE_GLYPH[kind]).map((el, i) => {
				const Tag = ELEMENT[el.tag];
				return <Tag key={i} {...el.props} />;
			})}
		</Svg>
	);
}

/**
 * The right tail of a session row: the kind's tone fading leftward, with its particles drifting on it.
 * Urgency turns the wash warm and keeps the kind's own particles. No kind: the type's quiet particles.
 */
export function TitleTail({
	type,
	kind,
	urgency = "none",
	box,
	wash = true,
}: {
	type: SessionType;
	kind: TitleKind | null;
	urgency?: Urgency /** False draws the particles only. */;
	wash?: boolean /** Overrides the tail's box, for cards that keep it clear of a trailing column. */;
	box?: ViewStyle;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const reduce = useReducedMotion();
	const tone = kind ? TITLE_ART[kind].tone : SESSION_TONES[SESSION_TYPE_TONE[type]].base[dark ? "dark" : "light"];
	const parts = kind ? TITLE_PARTS[kind] : type === "HOLIDAY" ? [] : TYPE_PARTS[type];
	const gradient = tailGradient(tone, urgency, dark);
	return (
		<>
			{wash ? (
				<LinearGradient
					pointerEvents="none"
					colors={gradient.colors}
					locations={gradient.locations}
					start={{ x: 1, y: 0 }}
					end={{ x: 0, y: 0 }}
					style={[tailStyle, box]}
				/>
			) : null}
			<View pointerEvents="none" style={[tailStyle, box, kind ? null : { opacity: 0.55 }]}>
				{parts.map(([shape, color, motion], i) => (
					<Particle key={i} index={i} shape={shape} color={color} motion={motion} reduce={!!reduce} />
				))}
			</View>
		</>
	);
}
