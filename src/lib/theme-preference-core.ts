/** Pure theme rules, kept free of React Native so Vitest can run them. */
export type ThemePreference = "light" | "dark" | "system";

export const THEME_PREFERENCES = ["light", "dark", "system"] as const;

/** A stored value that is not a known choice falls back to following the OS. */
export function parseThemePreference(raw: unknown): ThemePreference {
	return (THEME_PREFERENCES as readonly unknown[]).includes(raw) ? (raw as ThemePreference) : "system";
}
