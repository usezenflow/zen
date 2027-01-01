// A typed exam and a repeat, over the real reader and server: saved once, at the length the add screen showed.
import { act, renderHook } from "@testing-library/react-native";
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
jest.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: jest.fn() }) }));
jest.mock("@/hooks/use-ask-conflict", () => ({ useAskConflict: () => jest.fn(async () => false) }));
jest.mock("@/hooks/use-offline", () => ({ useOffline: () => false }));
jest.mock("@/lib/palette/palette-disk", () => ({ paletteDisk: { load: () => ({ titles: {} }), save: () => {} } }));

const serverOf = () => jest.requireActual("@/lib/local-api").localServer();
type Row = { id: string; type: string; title: string; source: string; durationMinutes: number; prepForSessionId: string | null; scheduledStartTime: Date };

beforeEach(async () => {
	jest.setSystemTime(new Date("2026-11-17T03:00:00Z")); // Tuesday 10:00 in Vietnam
	const server = await serverOf();
	await server.prisma.session.deleteMany({});
});

async function screen() {
	const { result, unmount } = await renderHook(() => useCaptureSubmit({ tz: "Asia/Saigon", setTyping: () => {} }));
	const run = async <X,>(go: () => X | Promise<X>) => {
		let out: X | undefined;
		await act(async () => {
			const p = go();
			await jest.advanceTimersByTimeAsync(3000);
			out = await p;
		});
		return out as X;
	};
	/** Every live row once the writes and the app's own planning have settled. */
	const saved = async (): Promise<Row[]> => {
		const server = await serverOf();
		await run(async () => {
			await server.serial(async () => {});
			await server.queue.drain();
		});
		return server.prisma.session.findMany({ where: { deleted: false } });
	};
	return { result, run, saved, unmount };
}

const minutes = (rows: { durationMinutes: number }[]) => rows.reduce((n, r) => n + r.durationMinutes, 0);
const shownMinutes = (slots: { start: Date; end: Date }[]) => slots.reduce((n, s) => n + (+s.end - +s.start) / 60_000, 0);

it.each<[string, string, number]>([
	["with no length", "thi hóa học 20/1 7h30", 360],
	["with the student's own", "thi triết học 25/11 8h, ôn 4 tiếng", 240],
	["tomorrow", "thi vật lý mai 8h", 180],
	["among other lines", "thi vật lý 25/11 8h\nmua bút\ndọn phòng\nthi hóa học 27/11 8h", 720],
])("a typed exam %s is saved with one study plan of the length shown", async (_, text, total) => {
	const { result, run, saved, unmount } = await screen();
	await run(() => result.current.submit(text));
	const { items } = result.current.review!;
	const shown = await run(() => result.current.peekBatch(items));
	const study = items.flatMap((item, i) => (item.examKey && item.type === "TASK" ? [shown[i] as { start: Date; end: Date }[]] : []));
	expect(study.reduce((n, s) => n + shownMinutes(s), 0)).toBe(total);
	await run(() => result.current.confirmAll(items));
	const rows = await saved();
	const exams = rows.filter((r) => r.type === "EXAM");
	const linked = rows.filter((r) => r.prepForSessionId);
	expect(rows.filter((r) => r.source === "AUTO")).toEqual([]);
	expect(new Set(linked.map((r) => r.prepForSessionId))).toEqual(new Set(exams.map((r) => r.id)));
	expect(minutes(linked)).toBe(total);
	await unmount();
});

it("a typed exam saved without its study item still gets the app's plan", async () => {
	const { result, run, saved, unmount } = await screen();
	await run(() => result.current.submit("thi hóa học 25/11 8h"));
	await run(() => result.current.confirmAll(result.current.review!.items.filter((i) => i.type === "EXAM")));
	const rows = await saved();
	const exam = rows.find((r) => r.type === "EXAM")!;
	expect(rows.some((r) => r.source === "AUTO" && r.prepForSessionId === exam.id)).toBe(true);
	await unmount();
});

it.each([
	["chạy bộ mỗi sáng", "2026-11-17T03:50:00Z"],
	["chạy bộ mỗi sáng", "2026-11-17T04:00:00Z"],
	["đọc sách mỗi tối", "2026-11-17T14:45:00Z"],
])("%s typed at %s keeps its length on every later day", async (text, at) => {
	jest.setSystemTime(new Date(at));
	const { result, run, saved, unmount } = await screen();
	await run(() => result.current.submit(text));
	const { durationMinutes } = result.current.confirm!.item;
	await run(() => result.current.confirmOne());
	const rows = await saved();
	const later = rows.filter((r) => +r.scheduledStartTime > Date.parse("2026-11-17T17:00:00Z"));
	expect(later.length).toBeGreaterThan(20);
	expect([...new Set(later.map((r) => r.durationMinutes))]).toEqual([durationMinutes]);
	expect(durationMinutes).toBe(30);
	await unmount();
});
