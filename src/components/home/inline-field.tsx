import { type ReactNode, useState } from "react";
import { Pressable, type StyleProp, TextInput, type TextStyle } from "react-native";
import { T } from "@/components/home/t";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/**
 * Text typed in place. With `display` it reads as that node until tapped, then becomes the input; an empty value
 * shows `placeholder`. Without `display` it is always the input.
 */
export function InlineField({
	value,
	onChange,
	label,
	placeholder,
	maxLength,
	multiline,
	style,
	display,
	testID,
	onBlur,
}: {
	value: string;
	onChange: (text: string) => void;
	label: string;
	placeholder: string;
	maxLength: number;
	multiline?: boolean;
	style: StyleProp<TextStyle>;
	display?: ReactNode;
	testID?: string;
	onBlur?: () => void;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const [editing, setEditing] = useState(false);
	if (display !== undefined && !editing)
		return (
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={label}
				accessibilityValue={value ? { text: value } : undefined}
				testID={testID}
				onPress={() => setEditing(true)}
				// A 48pt target over the 12pt padding of the row around it; the text stays where it was.
				style={{ minHeight: 48, paddingVertical: 12, marginVertical: -12 }}
			>
				{value ? (
					display
				) : (
					<T className="text-muted-foreground">
						{placeholder}
					</T>
				)}
			</Pressable>
		);
	return (
		<TextInput
			testID={testID}
			accessibilityLabel={label}
			value={value}
			onChangeText={onChange}
			placeholder={placeholder}
			placeholderTextColor={token(dark, "mutedForeground")}
			maxLength={maxLength}
			multiline={multiline}
			autoFocus={display !== undefined}
			cursorColor={token(dark, "bar")}
			selectionColor={token(dark, "bar")}
			onBlur={() => {
				setEditing(false);
				onBlur?.();
			}}
			style={[{ color: token(dark, "foreground"), padding: 0 }, style]}
		/>
	);
}
