import { UI } from "@/core";
import * as Haptics from "expo-haptics";
import type { ComponentProps, ComponentType, ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { T } from "@/components/home/t";
import { Glass } from "@/components/ui/glass";
import { Text } from "@/components/ui/text";
import { tint, token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";
import { cn } from "@/lib/utils";

/** Visible round control: 56px, the mockups' `.round`. */
export const GLASS_SIZE = 56;
/** Small round control, 48px. */
export const GLASS_SMALL_SIZE = 48;
/** Touch target, the floor in docs/mobile/design.md: the small circle reaches it with a hit slop. */
export const GLASS_HIT_SIZE = 56;

export type GlassIcon = ComponentType<{ size?: number; color: string }>;

/** Round glass control (mockups/ui.css `.round`): a 56 or 48px circle, or a pill of the same height with children. */
export function GlassButton({
	accessibilityLabel,
	icon: Icon,
	iconSize = 26,
	children,
	badge,
	onPress,
	disabled = false,
	testID,
	style,
	accessibilityState,
	haptic = true,
	destructive = false,
	small = false,
}: {
	/** Required: icon-only buttons have no visible text. */
	accessibilityLabel: string;
	/** Icon-only when `children` is omitted; otherwise shown beside the label. */
	icon?: GlassIcon;
	/** Glyph size in px. */
	iconSize?: number;
	children?: ReactNode;
	/** Small dot or count pinned to the top-right corner of the glass. */
	badge?: ReactNode;
	onPress: () => void;
	disabled?: boolean;
	testID?: string;
	/** Placement only (position, margins). The glass look is fixed. */
	style?: ComponentProps<typeof View>["style"];
	accessibilityState?: { selected?: boolean; expanded?: boolean };
	/** Selection haptic on press. Turn off when the parent already fires one. */
	haptic?: boolean;
	/** Red ink and a faint red wash, for a delete control. */
	destructive?: boolean;
	/** 48 instead of 56. */
	small?: boolean;
}) {
	const { isDarkColorScheme } = useColorScheme();
	const ink = token(isDarkColorScheme, disabled ? "mutedForeground" : destructive ? "destructive" : "foreground");
	const iconOnly = children == null;
	const size = small ? GLASS_SMALL_SIZE : GLASS_SIZE;

	return (
		<View style={style}>
			<Pressable
				testID={testID}
				accessibilityRole="button"
				accessibilityLabel={accessibilityLabel}
				accessibilityState={{ ...accessibilityState, disabled }}
				disabled={disabled}
				onPress={() => {
					if (haptic) Haptics.selectionAsync().catch(() => {});
					onPress();
				}}
				hitSlop={(GLASS_HIT_SIZE - size) / 2}
				className="active:scale-[0.96] active:opacity-70"
				style={{ minWidth: size, minHeight: size, alignItems: "center", justifyContent: "center" }}
			>
				<Glass
					radius={size / 2}
					tint={disabled ? token(isDarkColorScheme, "btn") : undefined}
					style={[
						destructive && !disabled ? { borderColor: tint(UI[isDarkColorScheme ? "dark" : "light"].destructive, 0.4) } : null,
						iconOnly
							? { width: size, height: size, alignItems: "center", justifyContent: "center" }
							: { minHeight: size, minWidth: size, paddingVertical: 8, paddingHorizontal: 22, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
					]}
				>
					{destructive && !disabled ? (
						<View
							pointerEvents="none"
							style={[StyleSheet.absoluteFill, { borderRadius: size / 2, backgroundColor: token(isDarkColorScheme, "destructive"), opacity: 0.14 }]}
						/>
					) : null}
					{Icon ? <Icon size={iconSize} color={ink} /> : null}
					{iconOnly ? null : typeof children === "string" ? <Text className={cn("text-[15px] font-semibold", disabled && "text-muted-foreground")}>{children}</Text> : children}
				</Glass>
				{badge ? (
					<View pointerEvents="none" style={{ position: "absolute", right: 15, top: 14 }}>
						{badge}
					</View>
				) : null}
			</Pressable>
		</View>
	);
}

export type GlassSegment<T extends string> = {
	value: T;
	label: string;
	testID?: string;
};

/**
 * Segmented glass control (mockups/ui.css `.seg`): one glass track, the active segment filled ink.
 * Each segment has a 48pt touch target and a text label.
 */
export function GlassSegmented<T extends string>({
	segments,
	value,
	onValueChange,
	testID,
}: {
	segments: GlassSegment<T>[];
	value: T;
	onValueChange: (value: T) => void;
	testID?: string;
}) {
	const { isDarkColorScheme } = useColorScheme();
	return (
		<Glass radius={999} intensity={30} style={{ padding: 4, gap: 4, flexDirection: "row" }}>
			{segments.map(({ value: segValue, label, testID: segTestID }) => {
				const active = segValue === value;
				return (
					<Pressable
						key={segValue}
						className="active:opacity-70"
						testID={segTestID ?? testID}
						accessibilityRole="tab"
						accessibilityLabel={label}
						accessibilityState={{ selected: active }}
						onPress={() => {
							Haptics.selectionAsync().catch(() => {});
							onValueChange(segValue);
						}}
						style={{
							flex: 1,
							minHeight: 48,
							paddingVertical: 8,
							borderRadius: 999,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: active ? token(isDarkColorScheme, "foreground") : "transparent",
						}}
					>
						<T size={17} w={active ? "semibold" : "medium"} style={{ color: token(isDarkColorScheme, active ? "background" : "mutedForeground") }}>
							{label}
						</T>
					</Pressable>
				);
			})}
		</Glass>
	);
}
