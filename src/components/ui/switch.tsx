import * as React from "react";
import { Platform, View } from "react-native";
import Animated, { interpolateColor, useAnimatedStyle, useDerivedValue } from "react-native-reanimated";
import * as SwitchPrimitives from "@/components/primitives/switch";
import { timeTo, useReducedMotion } from "@/lib/motion";
import { token, toRgba } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

import { cn } from "@/lib/utils";

// Mockups' `.toggle`: a 64x48 hit area around a 64x38 track with a 30pt thumb at 4pt, 26pt travel.
const THUMB_TRAVEL = 26;
/** The off track alone is 1.2:1 on a card; this outline is at least 3:1. The track's left padding gives up its width. */
const EDGE = 1.5;

const SwitchWeb = React.forwardRef<React.ElementRef<typeof SwitchPrimitives.Root>, React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>>(
	({ className, ...props }, ref) => (
		<SwitchPrimitives.Root
			className={cn(
				"peer h-12 w-16 shrink-0 cursor-pointer flex-row items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed",
				props.disabled && "opacity-50",
				className,
			)}
			{...props}
			ref={ref}
		>
			<View className={cn("h-[38px] w-16 justify-center rounded-full border-[1.5px] pl-[2.5px] transition-colors duration-200", props.checked ? "border-bar bg-bar" : "border-muted-foreground/[0.72] bg-line")}>
				<SwitchPrimitives.Thumb
					className={cn(
						"pointer-events-none block h-[30px] w-[30px] rounded-full shadow-[0_1px_4px_rgba(0,0,0,0.3)] transition-transform duration-200",
						props.checked ? "translate-x-[26px] bg-white dark:bg-background" : "translate-x-0 bg-white",
					)}
				/>
			</View>
		</SwitchPrimitives.Root>
	),
);

SwitchWeb.displayName = "SwitchWeb";

const SwitchNative = React.forwardRef<React.ElementRef<typeof SwitchPrimitives.Root>, React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>>(
	({ className, ...props }, ref) => {
		const { isDarkColorScheme: dark } = useColorScheme();
		const reduce = useReducedMotion();
		const off = token(dark, "line");
		const on = token(dark, "bar");
		const edge = toRgba([token(dark, "mutedForeground"), 0.72]);
		const translateX = useDerivedValue(() => timeTo(props.checked ? THUMB_TRAVEL : 0, reduce), [props.checked, reduce]);
		const animatedTrackStyle = useAnimatedStyle(() => ({
			backgroundColor: interpolateColor(translateX.value, [0, THUMB_TRAVEL], [off, on]),
			borderColor: interpolateColor(translateX.value, [0, THUMB_TRAVEL], [edge, on]),
		}));
		const animatedThumbStyle = useAnimatedStyle(() => ({
			transform: [{ translateX: translateX.value }],
		}));
		// Thumb is white, the page colour when on in dark.
		const thumb = props.checked && dark ? token(dark, "background") : "#FFFFFF";
		return (
			<SwitchPrimitives.Root className={cn("h-12 w-16 shrink-0 items-center justify-center", props.disabled && "opacity-50", className)} {...props} ref={ref}>
				<Animated.View style={[{ borderWidth: EDGE, paddingLeft: 4 - EDGE }, animatedTrackStyle]} className="h-[38px] w-16 justify-center rounded-full">
					<Animated.View style={animatedThumbStyle}>
						<SwitchPrimitives.Thumb
							className="h-[30px] w-[30px] rounded-full"
							style={{ backgroundColor: thumb, boxShadow: "0px 1px 4px rgba(0, 0, 0, 0.3)" }}
						/>
					</Animated.View>
				</Animated.View>
			</SwitchPrimitives.Root>
		);
	},
);
SwitchNative.displayName = "SwitchNative";

const Switch = Platform.select({
	web: SwitchWeb,
	default: SwitchNative,
});

export { Switch };
