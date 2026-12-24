import Svg, { Circle, Path, Rect } from "react-native-svg";
import { PATHS } from "./icon-paths";

export type IconName = keyof typeof PATHS;

/** One stroke icon; a few names carry an extra shape of their own. */
export function Ico({ name, size = 18, color, stroke = 2.2 }: { name: IconName; size?: number; color: string; stroke?: number }) {
	return (
		<Svg
			testID={`ico-${name}`}
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke={color}
			strokeWidth={stroke}
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<Path d={PATHS[name]} />
			{name === "clock" && <Circle cx={12} cy={13} r={8} />}
			{name === "calendar" && <Rect x={3} y={5} width={18} height={16} rx={2} />}
			{name === "pin" && <Circle cx={12} cy={9} r={2.5} />}
		</Svg>
	);
}
