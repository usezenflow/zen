// Short words said over a previewed plan, over the real reader and server: each does what it says or says it was not understood, and never touches the plan by accident.
import { act, renderHook } from "@testing-library/react-native";
import { format } from "date-fns";
import { withoutSitting } from "@/components/capture/sitting-sheet";
import { useCaptureSubmit } from "@/hooks/use-capture-submit";

jest.mock("expo-router", () => ({ useRouter: () => ({ replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true }) }));
jest.mock("react-native-mmkv", () => ({ createMMKV: () => ({ getString: () => undefined, set: () => {}, remove: () => {}, getAllKeys: () => [] }) }));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }));
jest.mock("@/zen/lib/widgets", () => ({ pushWidgets: () => {} }));
jest.mock("expo-sqlite", () => ({
	openDatabaseAsync: async () => ({ execAsync: async () => {}, getAllAsync: async () => [], runAsync: async () => {}, withTransactionAsync: async (f: () => Promise<void>) => f() }),
}));
jest.mock("@/lib/local-api", () => jest.requireActual("@/lib/local-api"));
jest.mock("@/server/migrate", () => ({ migrateZen: async () => {} }));
jest.mock("@/hooks/use-dictation", () => ({ useDictation: () => ({ status: "idle", start: jest.fn(), stop: jest.fn() }) }));
jest.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: jest.fn() }) }));
jest.mock("@/hooks/use-ask-conflict", () => ({ useAskConflict: () => jest.fn() }));
jest.mock("@/hooks/use-offline", () => ({ useOffline: () => false }));
jest.mock("@/lib/palette/palette-disk", () => ({ paletteDisk: { load: () => ({ titles: {} }), save: () => {} } }));

async function screen() {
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
	const add = (words: string) => run(() => result.current.resend(`${result.current.sent.current.text}, ${words}`, "typed"));
	/** "Họp nhóm 18/11 09:00-10:00": the title, then each sitting; three and a count when there are more. */
	const shown = () => {
		const { review, confirm } = result.current;
		if (review) return `list: ${review.items.map((i) => i.title).join(" + ")}`;
		const all = confirm!.slots.map((s) => `${format(s.start, "d/M HH:mm")}-${format(s.end, "HH:mm")}`);
		return [confirm!.item.title, all.length > 3 ? `${all.slice(0, 3).join(", ")} … ${all.at(-1)} (${all.length})` : all.join(", ")].join(" ");
	};
	return { result, run, add, shown, unmount };
}

// Tuesday 17/11/2026, 10:00.
const MEET = "họp nhóm mai 9h", MATH = "học toán 2 tiếng mai", GYM = "gym mỗi t2 t4 t6 18h trong 2 tuần";
it.each<[string, string, string]>([
	[MEET, "dời sang 10h", "Họp nhóm 18/11 10:00-11:00"],
	[MEET, "chuyển sang 14h", "Họp nhóm 18/11 14:00-15:00"],
	[MEET, "bắt đầu 10h", "Họp nhóm 18/11 10:00-11:00"],
	[MEET, "khoan, 10h", "Họp nhóm 18/11 10:00-11:00"],
	[MEET, "dời sang t6", "Họp nhóm 20/11 09:00-10:00"],
	[MEET, "move to friday", "Họp nhóm 20/11 09:00-10:00"],
	[MEET, "dời sang chiều", "Họp nhóm 18/11 13:00-14:00"],
	[MEET, "thêm 30 phút", "Họp nhóm 18/11 09:00-10:30"],
	[MEET, "bớt 15p", "Họp nhóm 18/11 09:00-09:45"],
	[MEET, "sau 14h", "Họp nhóm 18/11 14:00-15:00"],
	[MEET, "trước 9h", "Họp nhóm 18/11 08:00-09:00"],
	[MEET, "đổi thành họp lớp", "Họp lớp 18/11 09:00-10:00"],
	[MEET, "thêm 1 buổi t6", "Họp nhóm 18/11 09:00-10:00, 20/11 09:00-10:00"],
	[MEET, "hàng tuần", "Họp nhóm 18/11 09:00-10:00, 25/11 09:00-10:00, 2/12 09:00-10:00 … 17/3 09:00-10:00 (18)"],
	[MATH, "dời sang tối", "Học toán 18/11 19:00-21:00"],
	[MATH, "thêm 30p", "Học toán 18/11 09:00-10:30, 18/11 20:00-21:00"],
	[MATH, "lùi 30p", "Học toán 18/11 09:30-11:30"],
	[MATH, "lùi 1 ngày", "Học toán 19/11 09:00-11:00"],
	[MATH, "mỗi buổi 1 tiếng", "Học toán 18/11 09:00-10:00, 18/11 20:00-21:00"],
	[GYM, "lùi 1 ngày", "Gym 19/11 18:00-19:00, 21/11 18:00-19:00, 24/11 18:00-19:00 … 1/12 18:00-19:00 (6)"],
	[GYM, "bỏ t4", "Gym 20/11 18:00-19:00, 23/11 18:00-19:00, 27/11 18:00-19:00 … 30/11 18:00-19:00 (4)"],
	[GYM, "sang tuần sau", "Gym 25/11 18:00-19:00, 27/11 18:00-19:00, 30/11 18:00-19:00 … 7/12 18:00-19:00 (6)"],
	[GYM, "bỏ buổi đầu", "Gym 20/11 18:00-19:00, 23/11 18:00-19:00, 25/11 18:00-19:00 … 30/11 18:00-19:00 (5)"],
	[GYM, "xóa các buổi sau", "Gym 18/11 18:00-19:00"],
	[GYM, "19h", "Gym 18/11 19:00-20:00, 20/11 19:00-20:00, 23/11 19:00-20:00 … 30/11 19:00-20:00 (6)"],
	[GYM, "chuyển sang t3 t5", "Gym 19/11 18:00-19:00, 24/11 18:00-19:00, 26/11 18:00-19:00"],
])("%s, then %s", async (text, words, want) => {
	const { result, run, add, shown, unmount } = await screen();
	await run(() => result.current.submit(text));
	expect(await add(words)).toBe("");
	expect(shown()).toBe(want);
	await unmount();
});

it.each([
	[MEET, "khẩn cấp"], [MEET, "nhanh hơn"], [MEET, "hủy"], [MEET, "đến 25/12"], [MEET, "2 buổi"], [MEET, "t2 19h, t4 20h"],
	[MATH, "quan trọng"], [MATH, "ừm thì"], [GYM, "t2 19h, t4 20h"],
])("%s, then %s: not understood, and the plan stays", async (text, words) => {
	const { result, run, add, shown, unmount } = await screen();
	await run(() => result.current.submit(text));
	const [before, line] = [shown(), result.current.sent.current.text];
	expect(await add(words)).toBe("unclear");
	expect([shown(), result.current.sent.current.text]).toEqual([before, line]);
	await unmount();
});

it("later words never undo earlier ones, and taking the last ones off goes back", async () => {
	const { result, run, add, shown, unmount } = await screen();
	await run(() => result.current.submit(MATH));
	await add("tối");
	await add("90p");
	expect(shown()).toBe("Học toán 18/11 19:30-21:00");
	const line = result.current.sent.current.text;
	expect(await add("ở nhà")).toBe("");
	expect(shown()).toBe("Học toán 18/11 19:30-21:00");
	expect(await run(() => result.current.resend(line, "typed"))).toBe("");
	expect(shown()).toBe("Học toán 18/11 19:30-21:00");
	expect(await run(() => result.current.resend(`${MATH}, tối`, "typed"))).toBe("");
	expect(shown()).toBe("Học toán 18/11 19:00-21:00");
	await unmount();
});

it("a repeat moved to the day it already starts on stays whole", async () => {
	const { result, run, add, shown, unmount } = await screen();
	await run(() => result.current.submit(GYM));
	const before = shown();
	expect(await add("dời sang mai")).toBe("same");
	expect(shown()).toBe(before);
	await unmount();
});

it("a day more moves the deadline later, never earlier", async () => {
	const { result, run, add, unmount } = await screen();
	await run(() => result.current.submit(MATH));
	expect(await add("gia hạn 1 ngày")).toBe("");
	expect(result.current.confirm!.item.deadline).toBe("2026-11-19 23:59");
	await unmount();
});

it("words said after a change by hand change what is shown", async () => {
	const { result, run, add, shown, unmount } = await screen();
	await run(() => result.current.submit(GYM));
	const { item, slots } = result.current.confirm!;
	await act(async () => result.current.setSittings(item, slots.slice(0, 2).map((s) => ({ ...s, held: true }))));
	expect(await add("19h")).toBe("");
	expect(shown()).toBe("Gym 18/11 19:00-20:00, 20/11 19:00-20:00");
	await act(async () => result.current.followText());
	expect(result.current.confirm!.slots).toHaveLength(6);
	expect(format(result.current.confirm!.slots[0].start, "HH:mm")).toBe("19:00");
	await unmount();
});

it("more of the name joins it, and a second task goes to the list with the edited one", async () => {
	const { result, run, add, shown, unmount } = await screen();
	await run(() => result.current.submit(MATH));
	await add("tối");
	expect(await add("gọi mẹ 8h sáng t6")).toBe("");
	expect(shown()).toMatch(/^list: .*Học toán/);
	expect(result.current.review!.items.find((i) => i.title === "Học toán")!.windows).toEqual(["NIGHT"]);
	await unmount();
});

it("a length that was said is saved with the sessions left after one is removed by hand", async () => {
	const { result, run, unmount } = await screen();
	await run(() => result.current.submit("viết luận 6 tiếng trước cn"));
	const { item, slots } = result.current.confirm!;
	expect(slots.length).toBeGreaterThan(1);
	const [cut, left] = withoutSitting(item, slots, 0);
	await act(async () => result.current.setSittings(cut, left));
	await run(async () => {
		result.current.confirmOne();
		await jest.advanceTimersByTimeAsync(3000);
	});
	const server = await jest.requireActual("@/lib/local-api").localServer();
	const rows: { scheduledStartTime: Date }[] = await server.prisma.session.findMany({ where: { title: "Viết luận", deleted: false } });
	expect(rows.map((r) => format(r.scheduledStartTime, "d HH:mm")).sort()).toEqual(left.map((s) => format(s.start, "d HH:mm")).sort());
	expect(result.current.failed).toBe(false);
	await unmount();
});

it("a clock said after a day change of a repeat is its new time", async () => {
	const { result, run, add, shown, unmount } = await screen();
	await run(() => result.current.submit(GYM));
	expect(await add("bỏ t4")).toBe("");
	expect(await add("19h")).toBe("");
	expect(shown()).toMatch(/^Gym 20\/11 19:00-20:00/);
	await unmount();
});

it("an event is never moved to an hour already gone", async () => {
	const { result, run, add, shown, unmount } = await screen();
	await run(() => result.current.submit("họp nhóm 20h"));
	expect(await add("dời 9h")).toBe("full");
	expect(shown()).toBe("Họp nhóm 17/11 20:00-21:00");
	await unmount();
});

it("an earliest hour stays when a latest one is said", async () => {
	const { result, run, add, shown, unmount } = await screen();
	await run(() => result.current.submit("viết luận 2 tiếng hôm nay"));
	expect(await add("sau 20h")).toBe("");
	expect(await add("trước 23h")).toBe("");
	expect(shown()).toBe("Viết luận 17/11 20:00-22:00");
	await unmount();
});

it("a length shorter than the sessions set by hand drops none of them", async () => {
	const { result, run, add, shown, unmount } = await screen();
	await run(() => result.current.submit(MATH));
	const { item, slots } = result.current.confirm!;
	await act(async () => result.current.setSittings(item, slots.map((s) => ({ ...s, held: true }))));
	const before = shown();
	expect(await add("30p")).toBe("full");
	expect(shown()).toBe(before);
	await unmount();
});

describe("three sessions this week, morning or evening, said on Friday 1/1/2027 at 00:10", () => {
	beforeEach(() => jest.setSystemTime(new Date("2026-12-31T17:10:00Z")));
	const check = (slots: { start: Date; end: Date }[]) => {
		expect(slots.map((s) => format(s.start, "d/M"))).toEqual(["1/1", "2/1", "3/1"]);
		for (const s of slots) {
			expect(+s.end - +s.start).toBe(90 * 60_000);
			const h = s.start.getHours();
			expect((h >= 6 && h < 11) || (h >= 18 && h < 22)).toBe(true);
		}
	};
	it.each(["plan mini podcast trong tuần 3 buổi sáng hoặc tối", "plan mini podcast tuần này, 3 buổi, sáng hoặc tối", "plan mini podcast 3 buổi trong tuần này sáng hoặc tối"])("%s, typed whole", async (text) => {
		const { result, run, unmount } = await screen();
		await run(() => result.current.submit(text));
		const { items } = result.current.review!;
		expect(items.map((i) => [i.title, i.rrule])).toEqual(Array(3).fill(["Plan mini podcast", undefined]));
		const placed = await run(() => result.current.peekBatch(items));
		check((placed as { start: Date; end: Date }[][]).flat());
		await unmount();
	});
	// "3 buổi" on a line already read used to cut the guessed hour in three: 30 minutes each
	it.each([
		["plan mini podcast trong tuần", "3 buổi", "sáng hoặc tối"],
		["plan mini podcast tuần này", "3 buổi", "sáng hoặc tối"],
		["plan mini podcast", "trong tuần", "3 buổi", "sáng hoặc tối"],
		["plan mini podcast", "trong tuần 3 buổi sáng hoặc tối"],
		["plan mini podcast 3 buổi", "tuần này", "sáng hoặc tối"],
	])("%s, then more of the line: %s %s %s", async (...said) => {
		const { result, run, add, unmount } = await screen();
		await run(() => result.current.submit(said[0]));
		for (const words of said.slice(1)) expect(await add(words)).toBe("");
		expect(result.current.confirm!.item.title).toBe("Plan mini podcast");
		check(result.current.confirm!.slots);
		await unmount();
	});
});
