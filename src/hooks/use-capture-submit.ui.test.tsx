// Sending text shows the wait before the reader runs, and a double tap reads once.
import { act, renderHook } from "@testing-library/react-native";
import { readText } from "@/api/nlu";
import { useCaptureSubmit } from "@/hooks/use-capture-submit";

jest.mock("expo-router", () => ({ useRouter: () => ({}) }));
jest.mock("react-native-mmkv", () => ({ createMMKV: () => ({ getString: () => undefined, set: () => {}, remove: () => {}, getAllKeys: () => [] }) }));
jest.mock("expo-secure-store", () => ({ __reset: () => {} }));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }));
jest.mock("@/api/nlu", () => ({ readText: jest.fn(async () => ({ items: [], mentions: [], dropped: [] })) }));
jest.mock("@/api/bulk", () => ({}));
jest.mock("@/api/tasks", () => ({ previewSession: jest.fn(async () => ({ slots: [] })), toCreateInput: (x: unknown) => x, listSessionSuggestions: jest.fn(async () => []) }));
jest.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: jest.fn() }) }));
jest.mock("@/hooks/use-ask-conflict", () => ({ useAskConflict: () => jest.fn() }));
jest.mock("@/lib/palette/palette-disk", () => ({ paletteDisk: { load: () => ({ titles: {} }), save: () => {} } }));

it("shows the reading state before it reads, and reads once for two taps", async () => {
	jest.useFakeTimers(); // a clock that only moves when told: a slow machine must not pass the frame early
	const { result, unmount } = await renderHook(() => useCaptureSubmit({ tz: "Asia/Saigon", setTyping: () => {} }));
	await act(async () => {
		void result.current.submit("hoc toan");
		void result.current.submit("hoc toan");
		for (let i = 0; i < 20; i++) await Promise.resolve();
	});
	expect(result.current.busy).toBe("reading");
	expect(readText).not.toHaveBeenCalled();
	await act(async () => {
		await jest.advanceTimersByTimeAsync(100);
	});
	expect(readText).toHaveBeenCalledTimes(1);
	expect(result.current.busy).toBeNull();
	expect(result.current.confirm).not.toBeNull();
	await unmount();
});
