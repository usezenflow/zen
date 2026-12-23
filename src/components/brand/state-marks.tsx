import { View } from "react-native";
import { KoiMark } from "@/components/brand/koi";
import { SpinKoi } from "@/components/brand/spin-koi";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** Loading: the koi turning. */
export function LoadingMark({ size = 72 }: { size?: number }) {
	return <SpinKoi size={size} />;
}

/** Empty: the koi in the brand green. */
export function EmptyMark({ size = 56, color }: { size?: number; color?: string }) {
	const dark = useColorScheme().isDarkColorScheme;
	return <KoiMark size={size} color={color ?? token(dark, "bar")} />;
}

/** Load failed: the koi upside down in the warning ink. */
export function ErrorMark({ size = 84 }: { size?: number }) {
	const dark = useColorScheme().isDarkColorScheme;
	return (
		<View style={{ transform: [{ rotate: "180deg" }] }}>
			<KoiMark size={size} color={token(dark, "kindExamInk")} />
		</View>
	);
}

/** Offline: the koi in the quiet ink. */
export function OfflineMark({ size = 56 }: { size?: number }) {
	const dark = useColorScheme().isDarkColorScheme;
	return <KoiMark size={size} color={token(dark, "mutedForeground")} />;
}
