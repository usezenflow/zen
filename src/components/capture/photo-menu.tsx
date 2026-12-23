import { MenuView } from "@expo/ui/community/menu";
import { View } from "react-native";
import { UiIcon } from "@/components/Icons";
import { t } from "@/lib/i18n";
import { useColorScheme } from "@/lib/useColorScheme";

export type PhotoSource = "camera" | "library";

/** The camera button: a tap drops the system menu, take a photo or choose one. */
export function PhotoMenu({ color, testID, onPick }: { color: string; testID: string; onPick: (from: PhotoSource) => void }) {
	const { isDarkColorScheme } = useColorScheme();
	return (
		<MenuView
			colorScheme={isDarkColorScheme ? "dark" : "light"}
			style={{ width: 48, height: 48 }}
			actions={[
				{ id: "camera", title: t("Take a photo"), image: "camera" },
				{ id: "library", title: t("Choose from library"), image: "photo" },
			]}
			onPressAction={(e) => onPick(e.nativeEvent.event as PhotoSource)}
		>
			{/* MenuView takes the tap, so this is a plain view. */}
			<View
				testID={testID}
				accessible
				accessibilityRole="button"
				accessibilityLabel={t("Add a photo")}
				style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
			>
				<UiIcon name="camera" size={26} color={color} />
			</View>
		</MenuView>
	);
}
