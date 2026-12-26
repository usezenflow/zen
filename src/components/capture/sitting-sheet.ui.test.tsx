// One sitting of the add screen's preview, edited in its sheet, over the real reader and server.
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import { createSession } from "@/api/tasks";
import { SittingSheet } from "@/components/capture/sitting-sheet";
import { type CaptureSubmit, type Slot, useCaptureSubmit } from "@/hooks/use-capture-submit";
import { localServer } from "@/lib/local-api";

jest.mock("@/components/home/overlay-sheet", () => ({ OverlaySheet: ({ children }: { children: unknown }) => children }));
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
jest.mock("@/components/ui/type-badge", () => ({ TypeBadge: () => null, KIND_TOKENS: {} }));
jest.mock("@/hooks/use-ask-conflict", () => ({ useAskConflict: () => jest.fn() }));
jest.mock("@/hooks/use-offline", () => ({ useOffline: () => false }));
jest.mock("@/lib/palette/palette-disk", () => ({ paletteDisk: { load: () => ({ titles: {} }), save: () => {} } }));
jest.mock("@/components/home/edit-line", () => {
	const { TextInput } = jest.requireActual("react-native");
	return { EditLine: ({ onSubmit }: { onSubmit: (x: string, via: "typed") => void }) => <TextInput testID="line" onSubmitEditing={(e: { nativeEvent: { text: string } }) => onSubmit(e.nativeEvent.text, "typed")} /> };
});

/** The preview of `text`, then the list after `line` is said on its first sitting. */
async function edited(text: string, line: string) {
	const hook = await renderHook(() => useCaptureSubmit({ tz: "Asia/Saigon", setTyping: () => {} }));
	const wait = async (go: () => unknown) =>
		act(async () => {
			const p = go();
			await jest.advanceTimersByTimeAsync(2000);
			await p;
		});
	await wait(() => hook.result.current.submit(text));
	const { item, slots } = hook.result.current.confirm!;
	const onPreview = jest.fn();
	const view = await render(
		<SittingSheet item={item} slots={slots} index={0} tz="Asia/Saigon" due={item.deadline ? new Date(item.deadline.replace(" ", "T")) : null} kind="study" late={() => false} peek={hook.result.current.peek} onPreview={onPreview} onDone={() => {}} onClose={() => {}} />,
	);
	await wait(() => fireEvent(screen.getByTestId("line"), "submitEditing", { nativeEvent: { text: line } }));
	const after = onPreview.mock.lastCall?.[0] as Slot[] | undefined;
	await view.unmount();
	await hook.unmount();
	return { slots, after };
}

const lengths = (list: Slot[]) => list.map((s) => (+s.end - +s.start) / 60_000).sort();

// Due soon, a guessed task gets sittings longer than its usual 90 or 120 minutes.
it.each([
	["viết báo cáo ngày mai", "sang", 1, 6, 11],
	["viết báo cáo ngày mai", "chiều", 1, 13, 18],
	["làm đồ án hạn thứ 6", "sáng", 4, 6, 11],
])("%s, then %s on one sitting: it moves there whole, and no sitting is cut in two", async (text, line, count, from, to) => {
	const { slots, after } = await edited(text, line);
	expect(slots).toHaveLength(count);
	expect(lengths(after!)).toEqual(lengths(slots));
	const moved = after!.find((s) => s.held)!;
	expect(moved.start.getHours()).toBeGreaterThanOrEqual(from);
	expect(moved.end.getHours()).toBeLessThanOrEqual(to);
});

it("a morning with no gap long enough leaves the sitting whole", async () => {
	// Tomorrow 08:30 to 09:30 is taken: no 150 minutes in a row before 11:00.
	await createSession({ type: "DND", title: "Họp", durationMinutes: 60, scheduledStartTime: "2026-11-18T01:30:00.000Z" } as never);
	const { slots, after } = await edited("viết báo cáo ngày mai", "sang");
	expect(lengths(after!)).toEqual(lengths(slots));
	await (await localServer()).prisma.session.deleteMany({ where: {} });
});

it("Done and Remove wait while an edit is in flight, and Done keeps the edit once it settles", async () => {
	const hook = await renderHook(() => useCaptureSubmit({ tz: "Asia/Saigon", setTyping: () => {} }));
	await act(async () => {
		const p = hook.result.current.submit("viết báo cáo ngày mai");
		await jest.advanceTimersByTimeAsync(2000);
		await p;
	});
	const { item, slots } = hook.result.current.confirm!;
	let release!: () => void;
	const gate = new Promise<void>((r) => (release = r));
	// The server's answer for the moved sitting is held until the test lets it go.
	const peek: CaptureSubmit["peek"] = async (_item, held = []) => {
		await gate;
		return held;
	};
	const onDone = jest.fn();
	await render(
		<SittingSheet item={item} slots={slots} index={0} tz="Asia/Saigon" due={null} kind="study" late={() => false} peek={peek} onPreview={() => {}} onDone={onDone} onClose={() => {}} />,
	);
	await act(async () => {
		fireEvent(screen.getByTestId("line"), "submitEditing", { nativeEvent: { text: "8h tối nay" } });
		await jest.advanceTimersByTimeAsync(2000);
	});
	expect(screen.getByTestId("sit.done")).toBeDisabled();
	expect(screen.getByTestId("sit.remove")).toBeDisabled();
	await act(async () => {
		release();
		await jest.advanceTimersByTimeAsync(2000);
	});
	expect(screen.getByTestId("sit.done")).toBeEnabled();
	await fireEvent.press(screen.getByTestId("sit.done"));
	expect(onDone).toHaveBeenCalledTimes(1);
	const [, list] = onDone.mock.calls[0];
	expect(list).toHaveLength(slots.length);
	expect(list.some((s: Slot) => s.start.toISOString() === "2026-11-17T13:00:00.000Z")).toBe(true);
	await hook.unmount();
});
