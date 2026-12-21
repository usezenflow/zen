import Svg, { Circle, Ellipse, Path } from "react-native-svg";
import { BODY, EYE, FIN, HEAD } from "@/components/brand/koi-paths";
import { useColorScheme } from "@/lib/useColorScheme";

/** The koi: one stroke curling into an enso, from mockups/koi.js. `eye` is the paper colour. Ink and paper follow the theme unless passed. */
export function KoiMark({ size = 28, color, eye }: { size?: number; color?: string; eye?: string }) {
	const dark = useColorScheme().isDarkColorScheme;
	const ink = color ?? (dark ? "#ECEBE7" : "#1C1B19");
	const paper = eye ?? (dark ? "#141413" : "#F5F3EE");
	return (
		<Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel="zenflow">
			<Path d={BODY} fill={ink} />
			<Path d={FIN} fill={ink} />
			<Ellipse cx={HEAD.cx} cy={HEAD.cy} rx={HEAD.rx} ry={HEAD.ry} transform={`rotate(${HEAD.rot} ${HEAD.cx} ${HEAD.cy})`} fill={ink} />
			<Circle cx={EYE[0]} cy={EYE[1]} r={2} fill={paper} />
		</Svg>
	);
}
