import { UI } from "@/core";

// React Navigation's native header/tab-bar chrome takes plain color strings, not `className`.
// Derived from the core `UI` tokens, the same values app/global.css carries.
export const NAV_THEME = {
	light: {
		background: UI.light.background,
		border: UI.light.border,
		card: UI.light.card,
		notification: UI.light.destructive,
		primary: UI.light.primary,
		text: UI.light.foreground,
		mutedForeground: UI.light.mutedForeground,
	},
	dark: {
		background: UI.dark.background,
		border: UI.dark.border,
		card: UI.dark.card,
		notification: UI.dark.destructive,
		primary: UI.dark.primary,
		text: UI.dark.foreground,
		mutedForeground: UI.dark.mutedForeground,
	},
};
