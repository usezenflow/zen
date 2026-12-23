// What the mic does when the recogniser goes quiet: nothing heard opens the no-match screen, words heard are kept.
import { act, renderHook } from "@testing-library/react-native";
import { type DictationOptions, useDictation } from "@/hooks/use-dictation";

const mockHandlers: Record<string, (e: unknown) => void> = {};
jest.mock("expo-speech-recognition", () => ({
	ExpoSpeechRecognitionModule: {
		getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
		requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
		start: jest.fn(),
		stop: jest.fn(),
		abort: jest.fn(),
	},
	useSpeechRecognitionEvent: (name: string, fn: (e: unknown) => void) => {
		mockHandlers[name] = fn;
	},
}));
jest.mock("@/lib/session-cache", () => ({ getCachedWindowSessions: () => [] }));
jest.mock("@/lib/speech", () => ({ speechHints: () => [] }));
jest.mock("@/lib/speech-lang", () => ({ useSpeechLang: () => "vi-VN" }));

function options(): DictationOptions {
	const draftRef = { current: "" };
	return {
		draftRef,
		setDraft: (text: string) => {
			draftRef.current = text;
		},
		setTyping: jest.fn(),
		setDenied: jest.fn(),
		setFailed: jest.fn(),
		tz: "UTC",
		onSpoken: jest.fn(),
		onNoMatch: jest.fn(),
	};
}

async function listen(o: DictationOptions) {
	const hook = await renderHook(() => useDictation(o));
	await act(async () => {
		await hook.result.current.startListening();
	});
	expect(hook.result.current.listening).toBe(true);
	return hook;
}

describe("useDictation silence", () => {
	it("goes idle and opens the no-match screen when nothing was heard", async () => {
		const o = options();
		const { result } = await listen(o);
		await act(async () => mockHandlers.error({ error: "no-speech" }));
		expect(result.current.listening).toBe(false);
		expect(o.onNoMatch).toHaveBeenCalledTimes(1);
	});

	it("keeps the words heard before the silence and skips the no-match screen", async () => {
		const o = options();
		const { result } = await listen(o);
		await act(async () => mockHandlers.result({ results: [{ transcript: "hoc toan" }], isFinal: true }));
		await act(async () => mockHandlers.error({ error: "speech-timeout" }));
		expect(result.current.listening).toBe(false);
		expect(o.onNoMatch).not.toHaveBeenCalled();
		await act(async () => mockHandlers.end({}));
		expect(o.onSpoken).toHaveBeenCalledWith("hoc toan");
	});
});

it("leaves a second mounted mic alone while the first one listens", async () => {
	const [other, mine] = [options(), options()];
	await listen(mine);
	// Mounted last, so its handlers are the ones the mock keeps.
	await renderHook(() => useDictation(other));
	await act(async () => mockHandlers.result({ results: [{ transcript: "hoc toan" }], isFinal: true }));
	await act(async () => mockHandlers.end({}));
	expect(other.draftRef.current).toBe("");
	expect(other.onSpoken).not.toHaveBeenCalled();
});
