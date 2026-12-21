import AsyncStorage from "@react-native-async-storage/async-storage";
import { colorScheme } from "nativewind";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { parseThemePreference, type ThemePreference } from "./theme-preference-core";

export type { ThemePreference } from "./theme-preference-core";

const THEME_KEY = "theme";
let current: ThemePreference = "system";
const listeners = new Set<() => void>();

const systemDark = Platform.OS === "web" && typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;

// Web paints the `dark` class only when told, so "system" is resolved here, and again when the OS flips.
function syncWebScheme() {
	if (typeof window === "undefined") return;
	const dark = current === "dark" || (current === "system" && systemDark?.matches === true);
	colorScheme.set(dark ? "dark" : "light");
	// NativeWind may load before the CSS and miss the class name, so set it here too.
	document.documentElement.classList.toggle("dark", dark);
}
systemDark?.addEventListener("change", () => {
	if (current === "system") syncWebScheme();
});
if (Platform.OS === "web") syncWebScheme();

function apply(next: ThemePreference) {
	const changed = next !== current;
	current = next;
	if (Platform.OS === "web") syncWebScheme();
	else if (changed) colorScheme.set(next);
	if (changed) for (const listen of listeners) listen();
}

/** Applies and persists the choice. "system" follows the OS. */
export function setThemePreference(next: ThemePreference) {
	apply(next);
	AsyncStorage.setItem(THEME_KEY, next).catch(() => {});
}

/** Restores the saved choice at launch; no saved choice means "system". */
export async function loadThemePreference() {
	const raw = await AsyncStorage.getItem(THEME_KEY).catch(() => null);
	apply(parseThemePreference(raw));
}

function subscribe(listen: () => void) {
	listeners.add(listen);
	return () => listeners.delete(listen);
}

/** The chosen preference, not the resolved light or dark scheme. */
export function useThemePreference() {
	return useSyncExternalStore(
		subscribe,
		() => current,
		() => current,
	);
}
