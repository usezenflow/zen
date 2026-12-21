import { View } from "react-native";
import { T } from "@/components/home/t";
import type { UiIconName } from "@/components/Icons";
import { Button } from "@/components/ui/button";
import { Glass } from "@/components/ui/glass";
import { Text } from "@/components/ui/text";
import { type Kind, TypeBadge } from "@/components/ui/type-badge";

/** A glass card with a kind badge, a title, one line and an optional full-width action (mockups/ui.js `banner`). */
export function Banner({
	icon,
	kind = "task",
	title,
	body,
	action,
	onAction,
}: {
	icon: UiIconName;
	kind?: Kind;
	title: string;
	body?: string;
	action?: string;
	onAction?: () => void;
}) {
	return (
		<Glass radius={28} style={{ padding: 16, gap: 12 }}>
			<View className="flex-row items-center gap-3">
				<TypeBadge kind={kind} size="mid" icon={icon} />
				<View className="min-w-0 flex-1">
					<T v="t3" numberOfLines={1}>
						{title}
					</T>
					{body ? <T v="meta">{body}</T> : null}
				</View>
			</View>
			{action && onAction ? (
				<Button variant="secondary" size="act" className="w-full" onPress={onAction}>
					<Text>{action}</Text>
				</Button>
			) : null}
		</Glass>
	);
}
