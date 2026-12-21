import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { ctaGradient } from "@/lib/brand-gradient";

/** The 1px white top edge of `.btn.pri` and `.row .ic` (inset 0 1px 0). */
export function TopHighlight({ color = "rgba(255,255,255,0.55)" }: { color?: string }) {
	return <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, height: 1, backgroundColor: color }} />;
}

/**
 * The CTA fill of `.btn.pri` and `.pill .go`: the 140deg sun gradient, a top highlight and a bottom
 * shade. Fills its parent; `radius` clips it, so the parent keeps no `overflow: hidden`. Draws the
 * gradient only once measured.
 */
export function BrandGradient({
	radius = 0,
	shade = true,
}: {
	radius?: number /** False drops the bottom shade, for the oracle mockups' flat sunrise pills. */;
	shade?: boolean;
}) {
	const [box, setBox] = useState<{ w: number; h: number } | null>(null);
	const grad = box ? ctaGradient(box.w, box.h) : null;
	return (
		<View
			pointerEvents="none"
			// zIndex -1: on web, an absolute fill would otherwise paint over the static svg icons a button holds.
			style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden", zIndex: -1 }]}
			onLayout={({ nativeEvent: { layout } }) =>
				setBox((prev) => (prev?.w === layout.width && prev?.h === layout.height ? prev : { w: layout.width, h: layout.height }))
			}
		>
			{grad ? (
				<LinearGradient
					pointerEvents="none"
					colors={grad.colors as unknown as [string, string, string]}
					locations={grad.locations as unknown as [number, number, number]}
					start={grad.start}
					end={grad.end}
					style={StyleSheet.absoluteFill}
				/>
			) : null}
			<TopHighlight />
			{shade ? (
				<View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, backgroundColor: "rgba(170,70,0,0.26)" }} />
			) : null}
		</View>
	);
}
