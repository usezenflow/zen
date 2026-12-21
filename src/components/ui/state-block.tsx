import type { ReactNode } from "react";
import { View } from "react-native";
import { T } from "@/components/home/t";
import { Button } from "@/components/ui/button";
import { Glass } from "@/components/ui/glass";
import { Text } from "@/components/ui/text";

type StateAction = { label: string; onPress: () => void };

/** Mark, title, one line and up to two actions on a glass card: the layout of every empty and error state. */
export function StateBlock({
	mark,
	title,
	text,
	action,
	secondary,
	footer,
	compact = false,
	testID,
}: {
	mark: ReactNode;
	title: string;
	text?: string;
	action?: StateAction;
	secondary?: StateAction;
	footer?: ReactNode;
	/** Inline use inside a sheet or card: smaller title, no card. */
	compact?: boolean;
	testID?: string;
}) {
	const body = (
		<>
			{mark}
			<T v={compact ? "t3" : "t2"} w="semibold" className="text-center">
				{title}
			</T>
			{text ? (
				<T v="meta" className="max-w-[300px] text-center">
					{text}
				</T>
			) : null}
			{footer}
			{action ? (
				<Button onPress={action.onPress} testID={`${testID ?? "state"}.action`}>
					<Text>{action.label}</Text>
				</Button>
			) : null}
			{secondary ? (
				<Button variant="ghost" onPress={secondary.onPress} testID={`${testID ?? "state"}.secondary`}>
					<Text>{secondary.label}</Text>
				</Button>
			) : null}
		</>
	);
	if (compact)
		return (
			<View testID={testID} className="items-center gap-3 py-2">
				{body}
			</View>
		);
	return (
		<Glass radius={28} style={{ alignItems: "center", paddingVertical: 20, paddingHorizontal: 20, gap: 8 }}>
			<View testID={testID} className="items-center gap-2">
				{body}
			</View>
		</Glass>
	);
}
