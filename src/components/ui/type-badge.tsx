import type { UiToken } from "@/core";
import { cloneElement, isValidElement, type ReactElement } from "react";
import { View } from "react-native";
import { UiIcon, type UiIconName } from "@/components/Icons";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** Event kinds of mockups/ui.js: one colour, one icon, one label. */
export type Kind = "lec" | "asg" | "exam" | "study" | "task" | "dnd" | "hol";

/** Fill and ink tokens of a kind. */
export const KIND_TOKENS: Record<Kind, { fill: UiToken; ink: UiToken }> = {
	lec: { fill: "kindLec", ink: "kindLecInk" },
	asg: { fill: "kindAsg", ink: "kindAsgInk" },
	exam: { fill: "kindExam", ink: "kindExamInk" },
	study: { fill: "kindStudy", ink: "kindStudyInk" },
	task: { fill: "kindTask", ink: "kindTaskInk" },
	dnd: { fill: "kindDnd", ink: "kindDndInk" },
	hol: { fill: "kindHol", ink: "kindHolInk" },
};

const ICON: Record<Kind, UiIconName> = { lec: "book", asg: "page", exam: "cap", study: "pencil", task: "circle", dnd: "dnd", hol: "sun" };

const SIZE = {
	mini: { box: 22, icon: 14, stroke: 2 },
	row: { box: 40, icon: 22, stroke: 1.5 },
	mid: { box: 44, icon: 22, stroke: 1.5 },
	big: { box: 56, icon: 26, stroke: 1.5 },
} as const;

/** The kind's disc: glyph in the kind ink on its fill (mockups/ui.css `.badge`). `icon` is a named glyph or an element, drawn in the ink. */
export function TypeBadge({
	kind,
	size = "big",
	icon,
	label,
	dark: forced,
}: {
	kind: Kind;
	size?: keyof typeof SIZE;
	icon?: UiIconName | ReactElement<{ size?: number; color?: string }>;
	/** Read aloud. Without it the badge is decorative. */
	label?: string;
	/** Dark tokens in both modes, for the ink card. */
	dark?: boolean;
}) {
	const s = SIZE[size];
	const { isDarkColorScheme } = useColorScheme();
	const dark = forced ?? isDarkColorScheme;
	const ink = token(dark, KIND_TOKENS[kind].ink);
	return (
		<View
			accessible={label != null}
			accessibilityLabel={label}
			className="items-center justify-center rounded-full"
			style={{ width: s.box, height: s.box, backgroundColor: token(dark, KIND_TOKENS[kind].fill) }}
		>
			{isValidElement(icon) ? (
				cloneElement(icon, { size: s.icon, color: ink })
			) : (
				<UiIcon name={icon ?? ICON[kind]} size={s.icon} color={ink} strokeWidth={s.stroke} />
			)}
		</View>
	);
}
