import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { type StyleProp, StyleSheet, type TextStyle, View } from "react-native";
import { MaskedView } from "@/components/ui/glass-kit";
import { Text } from "@/components/ui/text";

/** Width of the fade at the end of a cut title. */
const TAIL = 40;

/**
 * Title of at most `lines` lines. When it overflows, the end of the last line fades out (the mockups' `.clip`).
 * The fade is a mask, so the surface shows through in both themes.
 */
export function FadeTitle({
	children,
	lines = 1,
	className,
	style,
	testID,
}: {
	children: string;
	lines?: number;
	className?: string;
	style?: StyleProp<TextStyle>;
	testID?: string;
}) {
	const [box, setBox] = useState({ width: 0, height: 0 });
	const [needed, setNeeded] = useState(0);
	const cut = box.width > 0 && needed > lines;
	const title = (
		<Text testID={testID} numberOfLines={lines} ellipsizeMode="clip" className={className} style={style}>
			{children}
		</Text>
	);
	return (
		<View onLayout={(e) => setBox(e.nativeEvent.layout)}>
			<View style={{ overflow: "hidden" }}>
				{/* Unwrapped copy, only measured. Hidden so screen readers take the full title once. */}
				<View
					pointerEvents="none"
					accessibilityElementsHidden
					importantForAccessibility="no-hide-descendants"
					style={{ position: "absolute", left: 0, top: 0, right: 0, opacity: 0 }}
				>
					<Text className={className} style={style} onTextLayout={(e) => setNeeded(e.nativeEvent.lines.length)}>
						{children}
					</Text>
				</View>
				{cut ? (
					<MaskedView
						maskElement={
							<View style={StyleSheet.absoluteFill}>
								<View style={{ flex: lines - 1, backgroundColor: "#000" }} />
								<LinearGradient
									colors={["#000", "#000", "transparent"]}
									locations={[0, Math.max(0, 1 - TAIL / box.width), 1]}
									start={{ x: 0, y: 0.5 }}
									end={{ x: 1, y: 0.5 }}
									style={{ flex: 1 }}
								/>
							</View>
						}
					>
						{title}
					</MaskedView>
				) : (
					title
				)}
			</View>
		</View>
	);
}
