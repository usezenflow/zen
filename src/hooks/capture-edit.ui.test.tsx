// The add screen's plan, changed before it is saved, over the real reader and server.
import { act, renderHook } from "@testing-library/react-native";
import { useCaptureSubmit } from "@/hooks/use-capture-submit";

jest.mock("expo-router", () => ({ useRouter: () => ({ replace: jest.fn(), back: jest.fn(), canGoBack: () => true }) }));
jest.mock("react-native-mmkv", () => ({ createMMKV: () => ({ getString: () => undefined, set: () => {}, remove: () => {}, getAllKeys: () => [] }) }));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }));
jest.mock("@/zen/lib/widgets", () => ({ pushWidgets: () => {} }));
jest.mock("expo-sqlite", () => ({
	openDatabaseAsync: async () => ({ execAsync: async () => {}, getAllAsync: async () => [], runAsync: async () => {}, withTransactionAsync: async (f: () => Promise<void>) => f() }),
}));
jest.mock("@/lib/local-api", () => jest.requireActual("@/lib/local-api"));
jest.mock("@/server/migrate", () => ({ migrateZen: async () => {} }));
jest.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: jest.fn() }) }));
jest.mock("@/hooks/use-ask-conflict", () => ({ useAskConflict: () => jest.fn() }));
jest.mock("@/hooks/use-offline", () => ({ useOffline: () => false }));
jest.mock("@/lib/palette/palette-disk", () => ({ paletteDisk: { load: () => ({ titles: {} }), save: () => {} } }));

it("the run for two weeks is 14 sittings; edits change the plan, and one it can't read leaves it", async () => {
	const { result, unmount } = await renderHook(() => useCaptureSubmit({ tz: "Asia/Saigon", setTyping: () => {} }));
	const run = async <X,>(go: () => Promise<X>) => {
		let out: X | undefined;
		await act(async () => {
			const p = go();
			await jest.advanceTimersByTimeAsync(1000);
			out = await p;
		});
		return out;
	};
	await run(() => result.current.submit("Cho công việc chạy bộ vào mỗi ngày lúc 6:00 đến 6:30 vòng hai tuần tiếp theo"));
	expect(result.current.confirm?.item.title).toBe("Chạy bộ");
	expect(result.current.confirm?.slots).toHaveLength(14);

	expect(await run(() => result.current.edit("đến cuối tuần sau", "typed"))).toBe("");
	const ends = result.current.confirm!.slots.at(-1)!.start;
	expect([ends.getMonth() + 1, ends.getDate()]).toEqual([11, 29]);

	expect(await run(() => result.current.edit("t2 t4 t6, 45 phút", "typed"))).toBe("");
	expect(new Set(result.current.confirm!.slots.map((s) => s.start.getDay()))).toEqual(new Set([1, 3, 5]));
	expect(result.current.confirm!.item.durationMinutes).toBe(45);

	const before = result.current.confirm;
	expect(await run(() => result.current.edit("ừm", "typed"))).toBe("unclear");
	expect(result.current.confirm).toBe(before);

	expect(await run(() => result.current.change({ count: 5 }, { time: 420 }))).toBe("");
	expect(result.current.confirm!.slots).toHaveLength(5);
	expect(result.current.confirm!.item.title).toBe("Chạy bộ");
	await unmount();
});
