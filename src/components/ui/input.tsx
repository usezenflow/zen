import * as React from "react";
import { TextInput, View } from "react-native";

import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";
import { cn } from "@/lib/utils";

type InputProps = {
	className?: string;
	placeholderClassName?: string;
	value?: string;
	defaultValue?: string;
	onChangeText?: (text: string) => void;
	placeholder?: string;
	secureTextEntry?: boolean;
	editable?: boolean;
	autoComplete?: "name" | "email" | "username" | "password" | "off";
	autoCapitalize?: "none" | "sentences" | "words" | "characters";
	autoCorrect?: boolean;
	autoFocus?: boolean;
	maxLength?: number;
	multiline?: boolean;
	numberOfLines?: number;
	returnKeyType?: any;
	onSubmitEditing?: (e: any) => void;
	onFocus?: (e: any) => void;
	onBlur?: (e: any) => void;
	onContentSizeChange?: (e: any) => void;
	disabled?: boolean;
	readOnly?: boolean;
	selectTextOnFocus?: boolean;
	keyboardAppearance?: any;
	keyboardType?: any;
	style?: any;
	testID?: string;
	accessible?: boolean;
	accessibilityLabel?: string;
	"aria-invalid"?: boolean;
	rightElement?: React.ReactNode;
	/** Text-input component to render — defaults to RN `TextInput`. Sheets pass
	 * `@gorhom/bottom-sheet`'s `BottomSheetTextInput` (via `BottomSheetInput`)
	 * so the sheet lifts above the keyboard on focus. */
	as?: React.ComponentType<any>;
};

const Input = React.forwardRef<React.ElementRef<typeof TextInput>, InputProps>(({ className, placeholderClassName, rightElement, as, ...props }, ref) => {
	const Component: React.ComponentType<any> = as ?? TextInput;
	const { isDarkColorScheme } = useColorScheme();
	const [focused, setFocused] = React.useState(false);
	const caret = token(isDarkColorScheme, "bar");
	// Mockups' `.field`: a 64pt glass pill, its edge near 3:1 on the page. The thicker focus and error border takes its width from the padding.
	const inputClassName = cn(
		"web:flex min-h-16 web:w-full rounded-[32px] bg-glass web:py-2 text-foreground placeholder:text-muted-foreground web:focus-visible:outline-none",
		props.editable === false && "opacity-50 web:cursor-not-allowed",
		props["aria-invalid"]
			? "border-2 border-destructive px-[21px]"
			: focused
				? "border-2 border-bar px-[21px]"
				: "border border-muted-foreground/[0.72] px-[22px] dark:border-muted-foreground/65",
		rightElement && "pr-16",
		className,
	);
	const input = (
		<Component
			ref={ref}
			className={inputClassName}
			placeholderClassName={cn("text-muted-foreground", placeholderClassName)}
			style={{ fontFamily: "Geist-Medium", fontSize: 19, fontVariant: ["tabular-nums"] }}
			selectionColor={caret}
			cursorColor={caret}
			// A placeholder is not read once the field has text.
			accessibilityLabel={props.placeholder}
			{...props}
			onFocus={(e: any) => {
				setFocused(true);
				props.onFocus?.(e);
			}}
			onBlur={(e: any) => {
				setFocused(false);
				props.onBlur?.(e);
			}}
		/>
	);

	if (!rightElement) return input;

	return (
		// The wrapper, not the input, takes the width: `flex-1` on the input alone
		// left the wrapper content-sized, so the pill clipped or shrank as you typed.
		<View className={cn("relative min-w-0", className?.includes("flex-1") ? "flex-1" : "w-full")}>
			{input}
			<View className="absolute right-3 top-1/2 -translate-y-1/2">{rightElement}</View>
		</View>
	);
});

Input.displayName = "Input";

export { Input };
