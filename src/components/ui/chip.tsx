import type { ReactNode } from "react";
import { View } from "react-native";
import { T } from "@/components/home/t";
import { KIND_TOKENS, type Kind } from "@/components/ui/type-badge";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** `danger` is for late and overdue only; the mockups draw it in the exam kind. */
export type ChipKind = Kind | "danger";

/** A label, never tappable (mockups/ui.css `.chip`). */
export function Chip({
	children,
	kind,
	green = false,
	dark: forced,
	testID,
}: {
	children: ReactNode;
	kind?: ChipKind;
	/** Solid mint pill with ink text, for a done or selected state. */
	green?: boolean;
	/** Dark tokens in both modes, for the ink card. */
	dark?: boolean;
	testID?: string;
}) {
	const { isDarkColorScheme } = useColorScheme();
	const dark = forced ?? isDarkColorScheme;
	const tone = kind ? KIND_TOKENS[kind === "danger" ? "exam" : kind] : null;
	return (
		<View
			testID={testID}
			className="min-h-9 flex-row items-center self-start rounded-full px-3.5 py-1"
			style={{ backgroundColor: token(dark, tone ? tone.fill : green ? "mint" : "btn") }}
		>
			<T v="meta" w={tone ? "semibold" : "medium"} className="shrink" style={{ color: token(dark, tone ? tone.ink : green ? "mintForeground" : "foreground") }}>
				{children}
			</T>
		</View>
	);
}
