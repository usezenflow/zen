import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { Pressable } from "react-native";
import { Spinner } from "@/components/ui/spinner";
import { Text, TextClassContext, TextSizeContext } from "@/components/ui/text";
import { useDelayedLoading } from "@/hooks/use-delayed-loading";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";
import { cn } from "@/lib/utils";

/**
 * Mockups' `.btn`: default is the ink pill (`go`), secondary the soft pill (`soft`), destructive the tinted pill (`danger`),
 * destructiveSolid the button that confirms a deletion, ghost a bare label. Flat, no glow. Default is at least 64 high, `act` 56.
 */
/** The destructive tint, light enough for its label to pass 4.5:1 on cards and floating chrome. Swipe-to-delete panels share it. */
export const DANGER_FILL = "bg-[rgba(231,217,213,0.66)] dark:bg-destructive/10";

const buttonVariants = cva(
	"group flex flex-row items-center justify-center rounded-full web:ring-offset-background web:transition-colors web:focus-visible:outline-none web:focus-visible:ring-2 web:focus-visible:ring-ring web:focus-visible:ring-offset-2",
	{
		variants: {
			variant: {
				default: "bg-primary web:hover:opacity-90 active:scale-[0.96] active:opacity-90",
				destructive: `border border-destructive/40 ${DANGER_FILL} web:hover:opacity-90 active:scale-[0.96] active:opacity-90`,
				destructiveSolid: "bg-destructive web:hover:opacity-90 active:scale-[0.96] active:opacity-90",
				mint: "bg-mint active:scale-[0.96] active:opacity-90",
				secondary: "bg-btn web:hover:opacity-80 active:scale-[0.96] active:opacity-80",
				ghost: "web:hover:opacity-80 active:scale-[0.96] active:opacity-60",
				link: "web:underline-offset-4 web:hover:underline web:focus:underline ",
			},
			size: {
				// Minimum heights, so large system text grows the button instead of being clipped.
				default: "min-h-16 min-w-14 gap-2.5 px-[22px] py-2",
				act: "min-h-14 min-w-14 gap-2.5 px-[22px] py-2",
				sm: "min-h-11 rounded-full px-3 py-2",
				lg: "min-h-14 rounded-full px-8 py-2",
				icon: "h-14 w-14",
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	},
);

/** Label size of the fixed-size buttons, exact (no TYPE_SCALE). */
const LABEL_SIZE = {
	default: { fontSize: 19, lineHeight: 25 },
	act: { fontSize: 17, lineHeight: 24 },
	sm: { fontSize: 15, lineHeight: 21 },
	lg: { fontSize: 19, lineHeight: 25 },
	icon: undefined,
} as const;

const buttonTextVariants = cva("shrink text-center web:whitespace-nowrap text-sm native:text-[17px] font-semibold web:transition-colors", {
	variants: {
		variant: {
			default: "text-primary-foreground",
			destructive: "text-destructive",
			destructiveSolid: "text-destructive-foreground",
			mint: "text-mint-foreground",
			secondary: "text-foreground group-active:text-foreground",
			ghost: "text-foreground group-active:text-foreground",
			link: "text-foreground group-active:underline",
		},
		size: {
			default: "",
			act: "",
			sm: "",
			lg: "native:text-lg",
			icon: "",
		},
	},
	defaultVariants: {
		variant: "default",
		size: "default",
	},
});

type ButtonProps = {
	className?: string;
	children?: React.ReactNode;
	disabled?: boolean;
	/** Shows the logo spinner in place of the label and blocks presses. */
	loading?: boolean;
	/** Label beside the spinner while loading (-ing form); defaults to `children`. */
	loadingLabel?: string;
	onPress?: () => void;
	onLongPress?: () => void;
	style?: any;
	testID?: string;
	accessible?: boolean;
	accessibilityLabel?: string;
	hitSlop?: number | { top?: number; bottom?: number; left?: number; right?: number };
	delayLongPress?: number;
} & VariantProps<typeof buttonVariants>;

/** The spinner's tone on each variant: page colour on the ink fill, the brand mark on the rest. */
const SPINNER_TONE = {
	default: "onPrimary",
	destructive: "primary",
	destructiveSolid: "onPrimary",
	mint: "primary",
	secondary: "primary",
	ghost: "primary",
	link: "primary",
} as const;

const Button = React.forwardRef<React.ElementRef<typeof Pressable>, ButtonProps>(
	({ className, variant, size, loading = false, loadingLabel, children, style, ...props }, ref) => {
		const disabled = props.disabled || loading;
		// Off, not busy: the soft pill and muted ink, icons included. A fade would wash out the label.
		const off = !!props.disabled && !loading;
		const muted = token(useColorScheme().isDarkColorScheme, "mutedForeground");
		const label = off
			? React.Children.map(children, (c) => (React.isValidElement<{ color?: string }>(c) && c.props.color ? React.cloneElement(c, { color: muted }) : c))
			: children;
		const bare = variant === "ghost" || variant === "link";
		const showSpinner = useDelayedLoading(loading);
		const tone = SPINNER_TONE[variant ?? "default"];
		const labelSize = LABEL_SIZE[size ?? "default"];
		return (
			<TextSizeContext.Provider value={labelSize}>
				<TextClassContext.Provider value={cn(disabled && "web:pointer-events-none", buttonTextVariants({ variant, size }), off && "text-muted-foreground")}>
					<Pressable
						className={cn(
							disabled && "web:pointer-events-none",
							showSpinner && "gap-2",
							buttonVariants({ variant, size, className }),
							off && !bare && "border-transparent bg-btn dark:bg-btn",
						)}
						ref={ref}
						role="button"
						{...props}
						style={style}
						disabled={disabled}
						accessibilityState={{ disabled, busy: loading }}
					>
						{showSpinner ? (
							<>
								<Spinner size={18} tone={tone} testID="button.spinner" />
								{loadingLabel ? <Text>{loadingLabel}</Text> : children}
							</>
						) : (
							label
						)}
					</Pressable>
				</TextClassContext.Provider>
			</TextSizeContext.Provider>
		);
	},
);
Button.displayName = "Button";

export type { ButtonProps };
export { Button, buttonTextVariants, buttonVariants };
