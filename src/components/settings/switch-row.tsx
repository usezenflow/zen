import type { ComponentProps } from "react";
import { View } from "react-native";
import { ListRow } from "@/components/ui/panel";
import { Switch } from "@/components/ui/switch";

/**
 * A pressable row that ends in a switch. The switch lies over the row, not inside it: VoiceOver reads a button
 * as one element and cannot reach what it holds.
 */
export function SwitchRow({
	checked,
	onCheckedChange,
	switchTestID,
	...row
}: Omit<ComponentProps<typeof ListRow>, "right"> & { checked: boolean; onCheckedChange: (on: boolean) => void; switchTestID?: string }) {
	return (
		<View>
			<ListRow {...row} right={<View className="w-16" />} />
			<View pointerEvents="box-none" className="absolute inset-y-0 right-4 justify-center">
				<Switch accessibilityLabel={row.title} testID={switchTestID} checked={checked} onCheckedChange={onCheckedChange} />
			</View>
		</View>
	);
}
