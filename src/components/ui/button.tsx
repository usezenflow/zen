import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { Pressable } from "react-native";
import { Spinner } from "@/components/ui/spinner";
import { Text, TextClassContext, TextSizeContext } from "@/components/ui/text";
import { useDelayedLoading } from "@/hooks/use-delayed-loading";
import { cn } from "@/lib/utils";

/**
 * Mockups' `.btn`: default is the ink pill (`go`), secondary the soft pill (`soft`), destructive the tinted pill (`danger`).
 * Flat, no glow. Default is 64 high, `act` 56.
 */
/** The destructive tint: CSS color-mix(in srgb, danger 14%, glass). Swipe-to-delete panels share it. */
export const DANGER_FILL = "bg-[rgba(231,217,213,0.66)] dark:bg-[rgba(226,186,172,0.2)]";

const buttonVariants = cva(
	"group flex flex-row items-center justify-center rounded-full web:ring-offset-background web:transition-colors web:focus-visible:outline-none web:focus-visible:ring-2 web:focus-visible:ring-ring web:focus-visible:ring-offset-2",
	{
		variants: {
			variant: {
				default: "bg-primary web:hover:opacity-90 active:scale-[0.96] active:opacity-90",
				destructive: `border border-destructive/40 ${DANGER_FILL} web:hover:opacity-90 active:scale-[0.96] active:opacity-90`,
				mint: "bg-mint active:scale-[0.96] active:opacity-90",
				outline: "bg-btn web:hover:opacity-80 active:scale-[0.96] active:opacity-80",
				secondary: "bg-btn web:hover:opacity-80 active:scale-[0.96] active:opacity-80",
				ghost: "bg-btn web:hover:opacity-80 active:scale-[0.96] active:opacity-80",
				link: "web:underline-offset-4 web:hover:underline web:focus:underline ",
			},
			size: {
				// No vertical padding: with a fixed height it only shrinks the box the label
				// is laid out in, `items-center` already centres it.
				default: "h-16 min-w-14 gap-2.5 px-[22px]",
				act: "h-14 min-w-14 gap-2.5 px-[22px]",
				sm: "h-11 rounded-full px-3",
				lg: "h-14 rounded-full px-8",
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
const LABEL_SIZE = { default: { fontSize: 19, lineHeight: 26.6 }, act: { fontSize: 17, lineHeight: 23.8 } } as const;

const buttonTextVariants = cva("web:whitespace-nowrap text-sm native:text-[17px] font-semibold web:transition-colors", {
	variants: {
		variant: {
			default: "text-primary-foreground",
			destructive: "text-destructive",
			mint: "text-mint-foreground",
			outline: "text-foreground",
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
	mint: "primary",
	outline: "primary",
	secondary: "primary",
	ghost: "primary",
	link: "primary",
} as const;

const Button = React.forwardRef<React.ElementRef<typeof Pressable>, ButtonProps>(
	({ className, variant, size, loading = false, loadingLabel, children, style, ...props }, ref) => {
		const disabled = props.disabled || loading;
		const showSpinner = useDelayedLoading(loading);
		const tone = SPINNER_TONE[variant ?? "default"];
		const fixed = size ?? "default";
		const labelSize = fixed === "default" || fixed === "act" ? LABEL_SIZE[fixed] : undefined;
		return (
			<TextSizeContext.Provider value={labelSize}>
				<TextClassContext.Provider value={cn(disabled && "web:pointer-events-none", buttonTextVariants({ variant, size }))}>
					<Pressable
						className={cn(disabled && "opacity-50 web:pointer-events-none", showSpinner && "gap-2", buttonVariants({ variant, size, className }))}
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
							children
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
