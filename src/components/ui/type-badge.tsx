import type { UiToken } from "@/core";
import { cloneElement, isValidElement, memo, type ReactElement } from "react";
import { View } from "react-native";
import { UiIcon, type UiIconName } from "@/components/Icons";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** Event kinds of mockups/ui.js: one colour, one icon, one label. */
export type Kind = "lec" | "asg" | "exam" | "study" | "task" | "dnd" | "hol" | "danger" | "plain";

/** Fill and ink tokens of a kind. */
export const KIND_TOKENS: Record<Kind, { fill: UiToken; ink: UiToken }> = {
	lec: { fill: "kindLec", ink: "kindLecInk" },
	asg: { fill: "kindAsg", ink: "kindAsgInk" },
	exam: { fill: "kindExam", ink: "kindExamInk" },
	study: { fill: "kindStudy", ink: "kindStudyInk" },
	task: { fill: "kindTask", ink: "kindTaskInk" },
	dnd: { fill: "kindDnd", ink: "kindDndInk" },
	hol: { fill: "kindHol", ink: "kindHolInk" },
	// Not sessions: something failed or is owed, and a setting that belongs to no kind.
	danger: { fill: "destructive", ink: "destructiveForeground" },
	plain: { fill: "btn", ink: "foreground" },
};

const ICON: Record<Kind, UiIconName> = { lec: "book", asg: "page", exam: "cap", study: "pencil", task: "list", dnd: "dnd", hol: "sun", danger: "warn", plain: "gear" };

const SIZE = {
	mini: { box: 22, icon: 14, stroke: 2 },
	row: { box: 40, icon: 22, stroke: 1.5 },
	mid: { box: 44, icon: 22, stroke: 1.5 },
	big: { box: 56, icon: 26, stroke: 1.5 },
} as const;

/** The kind's disc: glyph in the kind ink on its fill (mockups/ui.css `.badge`). `icon` is a named glyph or an element, drawn in the ink. */
export const TypeBadge = memo(function TypeBadge({
	kind,
	size = "big",
	icon,
	label,
	quiet = false,
	dark: forced,
}: {
	kind: Kind;
	size?: keyof typeof SIZE;
	icon?: UiIconName | ReactElement<{ size?: number; color?: string }>;
	/** Read aloud. Without it the badge is decorative. */
	label?: string;
	/** Over or done: the disc turns neutral and steps back. */
	quiet?: boolean;
	/** Dark tokens in both modes, for the ink card. */
	dark?: boolean;
}) {
	const s = SIZE[size];
	const { isDarkColorScheme } = useColorScheme();
	const dark = forced ?? isDarkColorScheme;
	const tones = KIND_TOKENS[quiet ? "dnd" : kind];
	const ink = token(dark, tones.ink);
	return (
		<View
			accessible={label != null}
			accessibilityLabel={label}
			className="items-center justify-center rounded-full"
			style={{ width: s.box, height: s.box, backgroundColor: token(dark, tones.fill) }}
		>
			{isValidElement(icon) ? (
				cloneElement(icon, { size: s.icon, color: ink })
			) : (
				<UiIcon name={icon ?? ICON[kind]} size={s.icon} color={ink} strokeWidth={s.stroke} />
			)}
		</View>
	);
});
