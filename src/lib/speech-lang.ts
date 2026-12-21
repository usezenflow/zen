import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useSyncExternalStore } from "react";

/** Spoken language of voice capture. Device-local; the recogniser reads it, not the UI locale. */
export const DEFAULT_SPEECH_LANG = "vi-VN";

export const SPEECH_LANGS: { value: string; label: string }[] = [
	{ value: "vi-VN", label: "Tiếng Việt" },
	{ value: "en-US", label: "English" },
];

const SPEECH_KEY = "speechLang";
let current = DEFAULT_SPEECH_LANG;
const listeners = new Set<() => void>();

function apply(next: string) {
	if (next === current) return;
	current = next;
	for (const listen of listeners) listen();
}

/** Applies and persists the choice. */
export function setSpeechLang(next: string) {
	apply(next);
	AsyncStorage.setItem(SPEECH_KEY, next).catch(() => {});
}

/** Restores the saved choice at launch; none saved means the default. */
export async function loadSpeechLang() {
	const raw = await AsyncStorage.getItem(SPEECH_KEY).catch(() => null);
	if (raw && SPEECH_LANGS.some((l) => l.value === raw)) apply(raw);
}

export const getSpeechLang = () => current;

function subscribe(listen: () => void) {
	listeners.add(listen);
	return () => listeners.delete(listen);
}

/** The chosen spoken language. Loads the saved choice on first use. */
export function useSpeechLang() {
	useEffect(() => {
		void loadSpeechLang();
	}, []);
	return useSyncExternalStore(
		subscribe,
		() => current,
		() => current,
	);
}
