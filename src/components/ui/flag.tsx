import { View } from "react-native";
import EnFlag from "@/assets/flags/en.svg";
import ViFlag from "@/assets/flags/vi.svg";

export type FlagCode = "en" | "vi";

const FLAGS: Record<FlagCode, typeof EnFlag> = { en: EnFlag, vi: ViFlag };

/** A 4:3 national flag from `assets/flags`. `size` is the height. */
export function Flag({ code, size = 16 }: { code: FlagCode; size?: number }) {
	const Icon = FLAGS[code];
	return <Icon width={(size * 4) / 3} height={size} />;
}

/** The flag cropped to a circle with a light ring, `size` across. */
export function RoundFlag({ code, size = 26 }: { code: FlagCode; size?: number }) {
	return (
		<View
			style={{
				width: size,
				height: size,
				borderRadius: size / 2,
				overflow: "hidden",
				alignItems: "center",
				justifyContent: "center",
				borderWidth: 1.5,
				borderColor: "rgba(255,255,255,0.9)",
			}}
		>
			<Flag code={code} size={size} />
		</View>
	);
}
