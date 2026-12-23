import { BlurView } from "expo-blur";
import { Platform, StyleSheet, View } from "react-native";
import { token } from "@/lib/palette/theme";

/** What a full-screen step stands on. Solid by default; only iOS, which can blur, lets a little of the page through. */
export function Backdrop({ dark }: { dark: boolean }) {
	const blurs = Platform.OS === "ios";
	return (
		<View pointerEvents="none" style={StyleSheet.absoluteFill}>
			{blurs ? <BlurView intensity={22} tint={dark ? "dark" : "light"} style={StyleSheet.absoluteFill} /> : null}
			<View style={[StyleSheet.absoluteFill, { backgroundColor: token(dark, blurs ? "dim" : "background") }]} />
		</View>
	);
}
