// The add screen's plan, changed before it is saved, over the real reader and server.
import { act, renderHook } from "@testing-library/react-native";
import { addDays, addMinutes, format } from "date-fns";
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

it("the run for two weeks is 14 sittings; words added to the line change the plan, other changes are read afresh", async () => {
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

	const line = (text: string) => run(() => result.current.resend(text, "typed"));
	const add = (words: string) => line(result.current.sent.current.text + words);

	expect(await add(", đến cuối tuần sau")).toBe("");
	const ends = result.current.confirm!.slots.at(-1)!.start;
	expect([ends.getMonth() + 1, ends.getDate()]).toEqual([11, 29]);

	expect(await add(", t2 t4 t6, 45 phút")).toBe("");
	expect(new Set(result.current.confirm!.slots.map((s) => s.start.getDay()))).toEqual(new Set([1, 3, 5]));
	expect(result.current.confirm!.item.durationMinutes).toBe(45);
	expect(result.current.sent.current.text).toMatch(/45 phút$/);

	const before = result.current.confirm;
	expect(await line(result.current.sent.current.text)).toBe("");
	expect(result.current.confirm).toBe(before);

	expect(await run(() => result.current.change({ count: 5 }, { time: 420 }))).toBe("");
	expect(result.current.confirm!.slots).toHaveLength(5);
	expect(result.current.confirm!.item.title).toBe("Chạy bộ");

	// Changed by hand: a new line with the same title leaves it alone, until the text is asked for.
	const byHand = result.current.confirm!.slots;
	expect(await line("Chạy bộ mỗi ngày lúc 9:00 đến 9:30 trong 1 tuần")).toBe("");
	expect(await add(", trừ chủ nhật")).toBe("");
	expect(result.current.confirm!.slots).toBe(byHand);
	await act(async () => result.current.followText());
	expect(result.current.confirm!.byText).toBeUndefined();
	expect(result.current.confirm!.slots.map((s) => s.start.getHours())).toEqual(Array(7).fill(9));
	expect(result.current.confirm!.slots.some((s) => s.start.getDay() === 0)).toBe(false);

	// Another title is another task: nothing by hand carries over.
	await run(() => result.current.change({ count: 5 }));
	expect(await line("Đi bơi mỗi ngày lúc 7:00 đến 8:00 trong 1 tuần")).toBe("");
	expect(result.current.confirm!.byText).toBeUndefined();
	expect(result.current.confirm!.slots).toHaveLength(7);

	// Changes the reader alone would take for a second task.
	for (const [words, sundays, start] of [[", trừ chủ nhật", 0, "06:00"], [", muộn hơn", 2, "06:30"], [", buổi tối", 2, "18:00"]] as const) {
		await line("Đi bơi mỗi ngày lúc 7:00 đến 8:00 trong 1 tuần");
		await line("Chạy bộ mỗi ngày lúc 6:00 đến 6:30 trong 2 tuần");
		expect(await add(words)).toBe("");
		expect(result.current.review).toBeNull();
		expect(result.current.confirm!.item.title).toBe("Chạy bộ");
		expect(result.current.confirm!.slots.filter((s) => s.start.getDay() === 0)).toHaveLength(sundays);
		expect(format(result.current.confirm!.slots[0].start, "HH:mm")).toBe(start);
	}

	// Words changed in the middle: the line is read afresh.
	expect(await line("Chạy bộ mỗi ngày lúc 7:00 đến 8:00 trong 1 tuần")).toBe("");
	expect(result.current.confirm!.slots).toHaveLength(7);
	expect(result.current.confirm!.slots[0].start.getHours()).toBe(7);

	// A second task added at the end is not a new time for the first, which keeps what was changed by hand.
	await run(() => result.current.change({ count: 3 }));
	const three = result.current.confirm!.item;
	await add(" và học lý 8h tối mai");
	expect(result.current.confirm).toBeNull();
	expect(result.current.review!.items).toHaveLength(2);
	expect(result.current.review!.items).toContain(three);
	await act(async () => result.current.followText());
	expect(result.current.review!.items).toHaveLength(2);
	expect(result.current.review!.items).not.toContain(three);
	await unmount();
});

it("a sitting moved by hand stays through a new line, and in the list when a second task joins", async () => {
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
	await run(() => result.current.submit("học toán 2 tiếng"));
	const { item, slots } = result.current.confirm!;
	const moved = [{ start: addDays(slots[0].start, 2), end: addDays(slots[0].end, 2), held: true }];
	await act(async () => result.current.setSittings(item, moved));

	expect(await run(() => result.current.resend("học toán 3 tiếng", "typed"))).toBe("");
	expect(result.current.confirm!.slots).toBe(moved);
	expect(result.current.confirm!.byText!.item.durationMinutes).toBe(180);

	await run(() => result.current.resend("học toán 3 tiếng và học lý 8h tối mai", "typed"));
	const { items } = result.current.review!;
	const placed = await run(() => result.current.peekBatch(items));
	expect(placed![items.indexOf(item)]).toMatchObject([{ start: moved[0].start, end: moved[0].end }]);
	await unmount();
});

const rowsOf = async (title: string) => {
	const server = await jest.requireActual("@/lib/local-api").localServer();
	const rows: { title: string; scheduledStartTime: Date; durationMinutes: number }[] = await server.prisma.session.findMany({ where: { title, deleted: false } });
	return rows.map((r) => [+r.scheduledStartTime, r.durationMinutes]).sort((a, b) => a[0] - b[0]);
};

// A fixed repeat past the 48-sitting cap of a split task, and one the server places.
it.each([
	["Bơi", "Bơi mỗi ngày lúc 6:00 đến 6:30 trong 8 tuần"],
	["Đọc sách", "đọc sách 30 phút mỗi ngày trong 2 tuần"],
])("a repeat set by hand saves the sittings shown: %s", async (title, text) => {
	const { result, unmount } = await renderHook(() => useCaptureSubmit({ tz: "Asia/Saigon", setTyping: () => {} }));
	const run = async (go: () => Promise<unknown>) =>
		act(async () => {
			const p = go();
			await jest.advanceTimersByTimeAsync(3000);
			await p;
		});
	await run(() => result.current.submit(text));
	const { item, slots } = result.current.confirm!;
	expect([item.title, !!item.rrule]).toEqual([title, true]);
	// The first is removed, the next one starts an hour later and runs 45 minutes.
	const shown = slots.slice(1).map((s, i) => (i ? s : { start: addMinutes(s.start, 60), end: addMinutes(s.start, 105), held: true }));
	await act(async () => result.current.setSittings(item, shown));
	await run(async () => result.current.confirmOne());
	expect(await rowsOf(title)).toEqual(shown.map((s) => [+s.start, (+s.end - +s.start) / 60_000]));
	await unmount();
});

it("a repeat set by hand keeps its sittings in the list with a second task", async () => {
	const { result, unmount } = await renderHook(() => useCaptureSubmit({ tz: "Asia/Saigon", setTyping: () => {} }));
	const run = async <X,>(go: () => Promise<X>) => {
		let out: X | undefined;
		await act(async () => {
			const p = go();
			await jest.advanceTimersByTimeAsync(2000);
			out = await p;
		});
		return out;
	};
	await run(() => result.current.submit("Nhảy dây mỗi ngày lúc 5:00 đến 5:30 trong 1 tuần"));
	const { item, slots } = result.current.confirm!;
	const shown = slots.slice(2).map((s) => ({ ...s, held: true }));
	await act(async () => result.current.setSittings(item, shown));
	await run(() => result.current.resend("Nhảy dây mỗi ngày lúc 5:00 đến 5:30 trong 1 tuần và học lý 8h tối mai", "typed"));
	const { items } = result.current.review!;
	const placed = await run(() => result.current.peekBatch(items));
	expect((placed![items.indexOf(item)] as typeof shown).map((s) => +s.start)).toEqual(shown.map((s) => +s.start));
	await run(async () => result.current.confirmAll(items));
	expect(await rowsOf("Nhảy dây")).toEqual(shown.map((s) => [+s.start, 30]));
	await unmount();
});
