import * as Haptics from "expo-haptics";
import { type ComponentType, type ForwardedRef, forwardRef, memo, type ReactElement, useCallback, useDeferredValue, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";
import { OverlaySheet, type OverlaySheetHandle } from "@/components/home/overlay-sheet";
import { T } from "@/components/home/t";
import { UiIcon } from "@/components/Icons";
import { type FlagCode, RoundFlag } from "@/components/ui/flag";
import { Glass } from "@/components/ui/glass";
import { Panel } from "@/components/ui/panel";
import { useAfterPaint } from "@/hooks/use-after-paint";
import { useLanguage } from "@/hooks/use-language";
import { t } from "@/lib/i18n";
import { APPEAR } from "@/lib/motion";
import { token, toRgba } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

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
	line,
	onPress,
}: {
	option: Option<string | number>;
	selected: boolean;
	/** The hairline over every row after the first. */
	line: boolean;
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
			className="active:opacity-70"
			style={{ minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}
		>
			{line ? <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1, backgroundColor: token(dark, "line") }} /> : null}
			{Icon ? (
				<View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: option.tone, alignItems: "center", justifyContent: "center" }}>
					<Icon size={18} color="#FFFFFF" />
				</View>
			) : option.flag ? (
				<RoundFlag code={option.flag} size={32} />
			) : null}
			<View style={{ flex: 1, minWidth: 0 }}>
				<T v="t3">{option.label}</T>
				{option.detail ? (
					<T v="meta" style={{ fontVariant: ["tabular-nums"] }}>
						{option.detail}
					</T>
				) : null}
			</View>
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

/** The rows. A searched list is long, so the sheet slides up over a skeleton and the rows follow. */
function Options({
	title,
	options: staticOptions,
	value,
	search,
	query,
	onPick,
}: Pick<OptionSheetProps<string | number>, "title" | "options" | "value" | "search"> & { query: string; onPick: (value: string | number) => void }) {
	const painted = useAfterPaint();
	const deferred = useDeferredValue(query);
	const found = useMemo(() => (painted ? search?.results(deferred) : undefined), [painted, search, deferred]);
	const options = found?.options ?? staticOptions;
	const hiddenCount = found?.total ? found.total - options.length : 0;

	if (search && !found)
		return (
			<View testID="options.skeleton" style={{ marginTop: 12 }}>
				{Array.from({ length: 10 }, (_, i) => (
					<View key={i} style={{ height: 64, justifyContent: "center", paddingHorizontal: 16 }}>
						<View className="h-6 w-1/2 rounded-[14px] bg-line" />
					</View>
				))}
			</View>
		);
	return (
		<Animated.View entering={search ? APPEAR : undefined}>
			{options.length ? (
				<View style={{ marginTop: 12 }} role="radiogroup" aria-label={title}>
					<Panel>
						{/* One child: `Panel` animates each of its own, too much for fifty rows at every key. */}
						<View>
							{options.map((option, i) => (
								<OptionRow key={option.value} option={option} selected={option.value === value} line={i > 0} onPress={onPick} />
							))}
						</View>
					</Panel>
				</View>
			) : null}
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
		</Animated.View>
	);
}

function OptionSheetInner<T extends string | number>(
	{ title, options, value, onSelect, search }: OptionSheetProps<T>,
	ref: ForwardedRef<OptionSheetHandle>,
) {
	useLanguage();
	const dark = useColorScheme().isDarkColorScheme;
	// The field's edge, near 3:1 like `Input`.
	const edge = toRgba([token(dark, "mutedForeground"), dark ? 0.65 : 0.72]);
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	/** Ticked while the sheet leaves; `value` follows once it is saved. */
	const [picked, setPicked] = useState<T | null>(null);

	const sheet = useRef<OverlaySheetHandle>(null);
	const close = useCallback(() => sheet.current?.dismiss(), []);
	const closed = () => {
		setOpen(false);
		setPicked(null);
	};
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
			setPicked(next as T);
			void Haptics.selectionAsync().catch(() => {});
			close();
			// A frame later: a new language redraws every screen, and the tick and the slide must not wait for it.
			requestAnimationFrame(() => onSelect(next as T));
		},
		[onSelect, close],
	);

	if (!open) return null;
	return (
		<OverlaySheet ref={sheet} onClose={closed}>
			<T v="t2" style={{ padding: 4 }}>
				{title}
			</T>
			{search ? (
				<View style={{ marginTop: 8 }}>
					<Glass radius={32} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingHorizontal: 20, borderColor: edge }}>
						<UiIcon name="search" size={24} color={token(dark, "mutedForeground")} />
						<TextInput
							value={query}
							onChangeText={setQuery}
							placeholder={search.placeholder}
							accessibilityLabel={search.placeholder}
							placeholderTextColor={token(dark, "mutedForeground")}
							autoCapitalize="none"
							autoCorrect={false}
							style={{ flex: 1, minHeight: 56, fontFamily: "Geist-Medium", fontSize: 19, color: token(dark, "foreground") }}
						/>
					</Glass>
				</View>
			) : null}
			<Options
				title={title}
				options={options}
				value={picked ?? value}
				search={search}
				query={query}
				onPick={pick}
			/>
		</OverlaySheet>
	);
}

/**
 * Single-choice sheet for the settings rows: lists `options`, ticks `value`, and closes
 * on a pick. Opened imperatively via ref.
 */
export const OptionSheet = forwardRef(OptionSheetInner) as <T extends string | number>(
	props: OptionSheetProps<T> & { ref?: ForwardedRef<OptionSheetHandle> },
) => ReactElement | null;
