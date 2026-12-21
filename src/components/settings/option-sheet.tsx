import * as Haptics from "expo-haptics";
import { type ComponentType, type ForwardedRef, forwardRef, memo, type ReactElement, useCallback, useImperativeHandle, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { OverlaySheet } from "@/components/home/overlay-sheet";
import { T } from "@/components/home/t";
import { UiIcon } from "@/components/Icons";
import { type FlagCode, RoundFlag } from "@/components/ui/flag";
import { Glass } from "@/components/ui/glass";
import { Panel } from "@/components/ui/panel";
import { useLanguage } from "@/hooks/use-language";
import { t } from "@/lib/i18n";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** Lets the pick show before the sheet closes. */
const PICK_CLOSE_DELAY = 180;

export interface OptionSheetHandle {
	open: () => void;
	close: () => void;
}

interface Option<T> {
	value: T;
	label: string;
	flag?: FlagCode;
	/** Icon shown in a disc before the label. */
	icon?: ComponentType<{ size?: number; color?: string }>;
	/** Disc colour of the icon. */
	tone?: string;
	/** Muted text right-aligned before the check (e.g. a GMT offset). */
	detail?: string;
}

interface OptionSheetProps<T extends string | number> {
	title: string;
	options: readonly Option<T>[];
	value: T;
	onSelect: (value: T) => void;
	/**
	 * Makes the sheet searchable: a search field is shown and `options` is
	 * ignored in favour of `search.results(query)`. `total` is the number of
	 * matches before truncation; when it exceeds what's returned, a hint asks
	 * the user to refine the search.
	 */
	search?: {
		placeholder: string;
		results: (query: string) => {
			options: readonly Option<T>[];
			total?: number;
		};
	};
}

/** Mockups `.opt`: 64pt row, the picked one carries a mint disc with a check. */
const OptionRow = memo(function OptionRow({
	option,
	selected,
	onPress,
}: {
	option: Option<string | number>;
	selected: boolean;
	onPress: (value: string | number) => void;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const Icon = option.icon;
	return (
		<Pressable
			onPress={() => onPress(option.value)}
			role="radio"
			aria-checked={selected}
			accessibilityState={{ checked: selected }}
			style={{ minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}
		>
			{Icon ? (
				<View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: option.tone, alignItems: "center", justifyContent: "center" }}>
					<Icon size={18} color="#FFFFFF" />
				</View>
			) : option.flag ? (
				<RoundFlag code={option.flag} size={32} />
			) : null}
			<T v="t3" style={{ flex: 1 }}>
				{option.label}
			</T>
			{option.detail ? (
				<T v="meta" style={{ fontVariant: ["tabular-nums"] }}>
					{option.detail}
				</T>
			) : null}
			<View
				style={{
					width: 28,
					height: 28,
					borderRadius: 14,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: selected ? token(dark, "mint") : undefined,
				}}
			>
				{selected ? <UiIcon name="check" size={16} strokeWidth={2.4} color={token(dark, "mintForeground")} /> : null}
			</View>
		</Pressable>
	);
});

function OptionSheetInner<T extends string | number>(
	{ title, options: staticOptions, value, onSelect, search }: OptionSheetProps<T>,
	ref: ForwardedRef<OptionSheetHandle>,
) {
	useLanguage();
	const dark = useColorScheme().isDarkColorScheme;
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const found = search?.results(query);
	const options = found?.options ?? staticOptions;
	const hiddenCount = found?.total ? found.total - options.length : 0;

	const close = useCallback(() => {
		clearTimeout(timer.current);
		setOpen(false);
	}, []);
	useImperativeHandle(
		ref,
		() => ({
			open: () => {
				setQuery("");
				setOpen(true);
			},
			close,
		}),
		[close],
	);

	const pick = useCallback(
		(next: string | number) => {
			onSelect(next as T);
			void Haptics.selectionAsync().catch(() => {});
			timer.current = setTimeout(close, PICK_CLOSE_DELAY);
		},
		[onSelect, close],
	);

	if (!open) return null;
	return (
		<OverlaySheet onClose={close}>
			<T v="t2" style={{ padding: 4 }}>
				{title}
			</T>
			{search ? (
				<View style={{ marginTop: 8 }}>
					<Glass radius={32} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingLeft: 20, paddingRight: 8 }}>
						<TextInput
							value={query}
							onChangeText={setQuery}
							placeholder={search.placeholder}
							placeholderTextColor={token(dark, "mutedForeground")}
							autoCapitalize="none"
							autoCorrect={false}
							style={{ flex: 1, height: 56, fontSize: 19, color: token(dark, "foreground") }}
						/>
						<UiIcon name="search" size={24} color={token(dark, "mutedForeground")} />
					</Glass>
				</View>
			) : null}
			<View style={{ marginTop: 12 }} role="radiogroup" aria-label={title}>
				<Panel>
					{options.map((option) => (
						<OptionRow key={option.value} option={option} selected={option.value === value} onPress={pick} />
					))}
				</Panel>
			</View>
			{search && options.length === 0 ? (
				<T v="meta" style={{ paddingVertical: 24, textAlign: "center" }}>
					{t("No matches")}
				</T>
			) : null}
			{hiddenCount > 0 ? (
				<T v="meta" style={{ paddingVertical: 12, textAlign: "center" }}>
					{t("Showing {n} of {total}. Search to find more.", { n: options.length, total: found?.total ?? 0 })}
				</T>
			) : null}
		</OverlaySheet>
	);
}

/**
 * Single-choice sheet for the settings rows: lists `options`, ticks `value`, and closes
 * shortly after `onSelect`. Opened imperatively via ref.
 */
export const OptionSheet = forwardRef(OptionSheetInner) as <T extends string | number>(
	props: OptionSheetProps<T> & { ref?: ForwardedRef<OptionSheetHandle> },
) => ReactElement | null;
