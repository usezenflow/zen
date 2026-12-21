import { KoiMark } from "@/components/brand/koi";
import { useColorScheme } from "@/lib/useColorScheme";

/**
 * The brand mark, drawn as the koi. `fill` picks the ink ("white", "grad" and "err" are the paper or ink of the theme).
 * `run` is kept for call sites and has no effect.
 */
export function HalvesMark({ size, fill = "white" }: { size: number; fill?: "white" | "grad" | "err" | string; run?: boolean }) {
	const { isDarkColorScheme: dark } = useColorScheme();
	const paper = dark ? "#141413" : "#f5f3ee";
	const ink = fill === "white" ? "#FFFFFF" : fill === "grad" || fill === "err" ? (dark ? "#f5f3ee" : "#1c1b19") : fill;
	return <KoiMark size={size} color={ink} eye={paper} />;
}
