// One sitting of the add screen's preview, edited in its sheet, over the real reader and server.
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import { isToday } from "date-fns";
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

/** The preview of `text`, then the list after `line` is said on its sitting `index`. */
async function edited(text: string, line: string | ((slots: Slot[]) => string), index = 0, peekOf?: (slots: Slot[]) => CaptureSubmit["peek"]) {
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
		<SittingSheet item={item} slots={slots} index={index} tz="Asia/Saigon" due={item.deadline ? new Date(item.deadline.replace(" ", "T")) : null} kind="study" late={() => false} peek={peekOf?.(slots) ?? hook.result.current.peek} onPreview={onPreview} onDone={() => {}} onClose={() => {}} />,
	);
	await wait(() => fireEvent(screen.getByTestId("line"), "submitEditing", { nativeEvent: { text: typeof line === "string" ? line : line(slots) } }));
	const after = onPreview.mock.lastCall?.[0] as Slot[] | undefined;
	const follows = !!screen.queryByText(/other sessions? follow|buổi khác dời theo/);
	const same = !!screen.queryByText(/Nothing changes|Không có gì thay đổi/);
	const full = !!screen.queryByText(/That time doesn't fit|Không xếp được giờ này/);
	await view.unmount();
	await hook.unmount();
	return { slots, after, follows, same, full };
}

const lengths = (list: Slot[]) => list.map((s) => (+s.end - +s.start) / 60_000).sort();

// Due soon, a guessed task gets sittings longer than its usual 90 or 120 minutes.
it.each([
	["viết báo cáo ngày mai", "toi", 1, 18, 23],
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

const starts = (list: Slot[]) => list.map((s) => +s.start).sort();

describe.each([0, 1, 2])("an edit of sitting %i of three", (index) => {
	it.each(["8am", "8h sáng", "20h", "buổi tối", "45 phút"])("%s leaves the other two where they are", async (line) => {
		const { slots, after, same, full } = await edited("plan mini podcast 3 buổi trước cn", line, index);
		expect(slots).toHaveLength(3);
		// no new list only when the sitting is already there, or is today's and that hour is over
		if (!after) return expect([same, full]).toEqual(line.startsWith("8") && isToday(slots[index].start) ? [false, true] : [true, false]);
		expect(starts(after)).toEqual(expect.arrayContaining(starts(slots.filter((_, i) => i !== index))));
		expect(after).toHaveLength(3);
	});
});

it("a sitting put on the hours of another moves that one only", async () => {
	const at = (s: Slot) => `${s.start.getDate()}/${s.start.getMonth() + 1} ${s.start.getHours()}h`;
	const { slots, after } = await edited("plan mini podcast 3 buổi trước cn", (list) => at(list[1]));
	expect(after).toHaveLength(3);
	expect(after!.find((s) => s.held)!.start).toEqual(slots[1].start);
	expect(starts(after!)).toContain(+slots[2].start);
	const list = [...after!].sort((a, b) => +a.start - +b.start);
	for (const [i, s] of list.slice(1).entries()) expect(+s.start).toBeGreaterThanOrEqual(+list[i].end);
});

it("a sitting sent to the time the edited one left is said to follow", async () => {
	const { slots, after, follows } = await edited(
		"plan mini podcast 3 buổi trước cn",
		(list) => `${list[1].start.getDate()}/${list[1].start.getMonth() + 1} ${list[1].start.getHours()}h`,
		0,
		(list) => async (_item, held = []) => [...held, { start: list[0].start, end: list[0].end }],
	);
	expect(starts(after!)).toEqual(starts(slots));
	expect(follows).toBe(true);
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
		return [...held, { start: new Date(2026, 10, 17, 20), end: new Date(2026, 10, 17, 22) }];
	};
	const onDone = jest.fn();
	await render(
		<SittingSheet item={item} slots={slots} index={0} tz="Asia/Saigon" due={new Date(item.deadline!.replace(" ", "T"))} kind="study" late={() => false} peek={peek} onPreview={() => {}} onDone={onDone} onClose={() => {}} />,
	);
	await act(async () => {
		fireEvent(screen.getByTestId("line"), "submitEditing", { nativeEvent: { text: "buổi tối" } });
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
