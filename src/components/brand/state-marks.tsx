import { View } from "react-native";
import { KoiMark } from "@/components/brand/koi";
import { SpinKoi } from "@/components/brand/spin-koi";

/** Loading: the koi turning. */
export function LoadingMark({ size = 72 }: { size?: number }) {
	return <SpinKoi size={size} />;
}

/** Empty: the koi faded to a quarter, from `mockups/logo.html`. */
export function EmptyMark({ size = 56, color }: { size?: number; color?: string }) {
	return (
		<View style={{ opacity: 0.25 }}>
			<KoiMark size={size} color={color} />
		</View>
	);
}

/** Load failed: the koi upside down and half faded. */
export function ErrorMark({ size = 84 }: { size?: number }) {
	return (
		<View style={{ opacity: 0.5, transform: [{ rotate: "180deg" }] }}>
			<KoiMark size={size} />
		</View>
	);
}

/** Offline: the faded koi with a soft shadow for the blurred edge. Android draws no coloured shadow, so it stays sharp there. */
export function OfflineMark({ size = 56 }: { size?: number }) {
	return (
		<View style={{ opacity: 0.25, shadowColor: "#1C1B19", shadowOpacity: 0.6, shadowRadius: 2, shadowOffset: { width: 0, height: 0 } }}>
			<KoiMark size={size} />
		</View>
	);
}
