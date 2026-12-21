import { type GlassSegment, GlassSegmented } from "@/components/ui/glass-button";
import { useLanguage } from "@/hooks/use-language";
import { t } from "@/lib/i18n";
import { setThemePreference, type ThemePreference, useThemePreference } from "@/lib/theme-preference";

/** Appearance as a text segmented control (mockups/views.js `seg`): light, dark or the phone's setting. */
export function ThemeSegment() {
	useLanguage();
	const preference = useThemePreference();
	const segments: GlassSegment<ThemePreference>[] = [
		{ value: "light", label: t("Light") },
		{ value: "dark", label: t("Dark") },
		{ value: "system", label: t("System") },
	];
	return <GlassSegmented testID="theme.segment" segments={segments} value={preference} onValueChange={setThemePreference} />;
}
