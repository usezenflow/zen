import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
	default: {
		getItem: async (k: string) => store.get(k) ?? null,
		setItem: async (k: string, v: string) => {
			store.set(k, v);
		},
	},
}));

import { DEFAULT_SPEECH_LANG, getSpeechLang, loadSpeechLang, setSpeechLang } from "../speech-lang";

beforeEach(() => {
	store.clear();
	setSpeechLang(DEFAULT_SPEECH_LANG);
});

describe("speech language", () => {
	it("defaults to Vietnamese", () => {
		expect(DEFAULT_SPEECH_LANG).toBe("vi-VN");
	});
	it("saves a choice and restores it at launch", async () => {
		setSpeechLang("en-US");
		expect(store.get("speechLang")).toBe("en-US");
		setSpeechLang(DEFAULT_SPEECH_LANG);
		store.set("speechLang", "en-US");
		await loadSpeechLang();
		expect(getSpeechLang()).toBe("en-US");
	});
	it("ignores a stored value that is not a supported language", async () => {
		store.set("speechLang", "fr-FR");
		await loadSpeechLang();
		expect(getSpeechLang()).toBe("vi-VN");
	});
});
