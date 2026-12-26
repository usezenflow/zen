import { UI } from "@/core";
import { Children, isValidElement, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import Animated from "react-native-reanimated";
import { T } from "@/components/home/t";
import { UiIcon } from "@/components/Icons";
import { Glass } from "@/components/ui/glass";
import { t } from "@/lib/i18n";
import { LEAVE, REFLOW } from "@/lib/motion";
import { tint, token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

const TABULAR = { fontVariant: ["tabular-nums" as const] };

/** One glass surface holding rows; every row after the first gets a 1px line inside its top edge (mockups `.panel`). */
export function Panel({ children, testID }: { children: ReactNode; testID?: string }) {
	const line = token(useColorScheme().isDarkColorScheme, "line");
	return (
		<View testID={testID}>
			<Glass radius={28} style={{ overflow: "hidden" }}>
				{Children.toArray(children).map((child, i) => (
					// By the row's own key: by index, deleting one row redrew every row after it.
					<Animated.View key={isValidElement(child) ? child.key : i} exiting={LEAVE} layout={REFLOW}>
						{i ? <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1, backgroundColor: line }} /> : null}
						{child}
					</Animated.View>
				))}
			</Glass>
		</View>
	);
}

/** Lead, title with an optional second line, trailing control (mockups `.lrow`). Pressable when `onPress` is given. */
export function ListRow({
	lead,
	title,
	sub,
	right,
	quiet,
	label,
	onPress,
	testID,
}: {
	lead: ReactNode;
	title: string;
	sub?: ReactNode;
	right?: ReactNode;
	/** Nothing to act on or read yet: the title steps back. */
	quiet?: boolean;
	/** What VoiceOver reads for a tappable row; the title and a plain `sub` when left out. */
	label?: string;
	onPress?: () => void;
	testID?: string;
}) {
	const body = (
		<View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 72, paddingVertical: 14, paddingLeft: 14, paddingRight: 16 }}>
			<View style={{ width: 44, alignItems: "center" }}>{lead}</View>
			<View style={{ flex: 1, minWidth: 0, gap: 4 }}>
				<T v="t3" className={quiet ? "text-muted-foreground" : undefined}>
					{title}
				</T>
				{typeof sub === "string" ? <T v="meta">{sub}</T> : sub}
			</View>
			{right}
		</View>
	);
	if (!onPress) return <View testID={testID}>{body}</View>;
	return (
		<Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label ?? (typeof sub === "string" && sub ? `${title}, ${sub}` : title)} onPress={onPress}>
			{body}
		</Pressable>
	);
}

/** The day's name, its date and its count (mockups `.dh`). */
export function DayHead({ name, date, right }: { name: string; date?: string; right?: string }) {
	return (
		<View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 10, paddingTop: 24, paddingBottom: 8, paddingLeft: 4, paddingRight: 17 }}>
			<T w="semibold" accessibilityRole="header" className="text-muted-foreground" style={{ flexShrink: 1 }}>
				{name}
			</T>
			{date ? (
				<T v="meta" style={TABULAR}>
					{date}
				</T>
			) : null}
			{right ? (
				<T v="meta" style={[TABULAR, { marginLeft: "auto" }]}>
					{right}
				</T>
			) : null}
		</View>
	);
}

/** Start over end in one column; `line` sets them side by side (mockups `.times`). */
export function Times({
	start,
	end,
	line = false,
	color,
}: {
	start: string;
	end?: string;
	line?: boolean /** Start colour, the exam ink for a late row. */;
	color?: string;
}) {
	return (
		<View style={line ? { flexDirection: "row", alignItems: "baseline", gap: 10 } : undefined}>
			<T v="t3" w="semibold" numberOfLines={1} style={[TABULAR, color ? { color } : null]}>
				{start}
			</T>
			{end ? (
				<T v="meta" numberOfLines={1} style={TABULAR}>
					{end}
				</T>
			) : null}
		</View>
	);
}

/** Round done control: a 48pt target around a 28pt ring, mint when on, dashed with a lock when `closed` (mockups `.check`, `.check.shut`). `onDelete` adds Delete as a screen reader action, for a row swiped away with no button of its own. */
export function Check({
	on,
	closed = false,
	onPress,
	onDelete,
	label,
	testID,
}: {
	on: boolean;
	closed?: boolean;
	onPress: () => void;
	onDelete?: () => void;
	label: string;
	testID?: string;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const ui = UI[dark ? "dark" : "light"];
	const ring = tint(ui.foreground, 0.5);
	return (
		<Pressable
			testID={testID}
			accessibilityRole="checkbox"
			accessibilityLabel={label}
			accessibilityState={{ checked: on }}
			accessibilityActions={onDelete ? [{ name: "delete", label: t("Delete") }] : undefined}
			onAccessibilityAction={(e) => e.nativeEvent.actionName === "delete" && onDelete?.()}
			onPress={onPress}
			style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
		>
			{({ pressed }) => (
				<View
					style={{
						width: 28,
						height: 28,
						borderRadius: 14,
						alignItems: "center",
						justifyContent: "center",
						borderWidth: 1.5,
						borderColor: on ? "transparent" : ring,
						borderStyle: closed ? "dashed" : "solid",
						backgroundColor: on ? token(dark, "mint") : "transparent",
						transform: [{ scale: pressed ? 0.96 : 1 }],
					}}
				>
					{on ? (
						<UiIcon name="check" size={16} color={token(dark, "mintForeground")} strokeWidth={2.4} />
					) : closed ? (
						<UiIcon name="lock" size={18} color={ui.mutedForeground} strokeWidth={2} />
					) : null}
				</View>
			)}
		</Pressable>
	);
}
