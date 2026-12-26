// Short lines on a saved item, over the real reader and server: what is saved is what the line says, and no sitting goes missing.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { createSession, listSessionsSpan } from "@/api/tasks";
import { EditSheet } from "@/components/home/edit-sheet";
import { t } from "@/lib/i18n";
import { localServer } from "@/lib/local-api";
import type { Session } from "@/shared";

jest.mock("@/components/home/overlay-sheet", () => {
	const { useImperativeHandle } = jest.requireActual("react");
	return {
		OverlaySheet: ({ ref, onClose, children }: { ref: never; onClose: () => void; children: unknown }) => {
			useImperativeHandle(ref, () => ({ dismiss: onClose }));
			return children;
		},
	};
});
// The real adapter and routes, with the rows in memory instead of SQLite.
jest.mock("@/zen/lib/widgets", () => ({ pushWidgets: () => {} }));
jest.mock("expo-sqlite", () => ({
	openDatabaseAsync: async () => ({ execAsync: async () => {}, getAllAsync: async () => [], runAsync: async () => {}, withTransactionAsync: async (f: () => Promise<void>) => f() }),
}));
jest.mock("@/lib/local-api", () => jest.requireActual("@/lib/local-api"));
jest.mock("@/server/migrate", () => ({ migrateZen: async () => {} }));
const mockToast = jest.fn();
jest.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: mockToast }) }));
jest.mock("expo-router", () => ({ useRouter: () => ({ navigate: jest.fn() }) }));
jest.mock("@/hooks/use-offline", () => ({ useOffline: () => false }));
jest.mock("@/components/ui/type-badge", () => ({ TypeBadge: () => null }));
jest.mock("@/components/home/edit-line", () => {
	const { TextInput } = jest.requireActual("react-native");
	return { EditLine: ({ onSubmit }: { onSubmit: (x: string, via: "typed") => void }) => <TextInput testID="line" onSubmitEditing={(e: { nativeEvent: { text: string } }) => onSubmit(e.nativeEvent.text, "typed")} /> };
});

const settle = (ms = 1000) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
const rows = async () => {
	const all = await listSessionsSpan(new Date("2026-11-17T00:00:00Z"), new Date("2027-01-20T00:00:00Z"));
	return all.sort((a, b) => (a.scheduledStartTime as string).localeCompare(b.scheduledStartTime as string));
};
const local = (s: Session) => new Date(Date.parse(s.scheduledStartTime as string) + 7 * 3600_000).toISOString().slice(5, 16);
const dayOf = (s: Session) => local(s).slice(0, 5);

/** Says each line on the first row and saves when the sheet offers to; what the sheet says of the last line, and what is there after. */
async function after(...lines: string[]) {
	const list = await rows();
	const view = await render(<EditSheet session={list[0]} sessions={list} tz="Asia/Saigon" now={new Date()} onPreview={() => {}} onMoved={() => {}} onClose={() => {}} />);
	await settle(100);
	for (const text of lines) {
		await fireEvent(screen.getByTestId("line"), "submitEditing", { nativeEvent: { text } });
		await settle();
	}
	const msg = ["unclear", "full", "same", "last", "none"].find((k) => screen.queryByTestId(`edit.msg.${k}`)) ?? "";
	const button = screen.queryByText(t("Save"));
	if (button) {
		await fireEvent.press(button);
		await settle();
	}
	await view.unmount();
	await settle(6000);
	return { msg, now: await rows() };
}
const make = async (rrule?: string, start = "2026-11-18T02:00:00.000Z", over = {}) =>
	void (await createSession({ type: "DND", title: "Gym", durationMinutes: 60, scheduledStartTime: start, ...(rrule && { rrule }), ...over } as never));

beforeEach(async () => {
	jest.clearAllMocks();
	await (await localServer()).prisma.session.deleteMany({ where: {} });
});
/** "18-24" and lone days, November past the 30th counted on: 31 is 1/12. */
const nth = (s: Session) => (Number(dayOf(s).slice(0, 2)) - 11) * 30 + Number(dayOf(s).slice(3));
const span = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// Tuesday 17/11/2026 10:00; every day from Wed 18/11 to 1/12 at 09:00.
it.each<[string, number[], string]>([
	["2 tuần 1 lần", [18], "09:00"],
	["1 tuần 2 buổi", [19, 23, 26, 30], "09:00"],
	["t2 t4 t6 20h", [18, 20, 23, 25, 27, 30], "20:00"],
	["tất cả lùi 1 ngày", span(19, 32), "09:00"],
	["tất cả dời sang mốt", span(19, 32), "09:00"],
	["tất cả sang tuần sau", span(25, 38), "09:00"],
	["until nov 25", span(18, 25), "09:00"],
	["skip nov 25", [...span(18, 24), ...span(26, 31)], "09:00"],
	["đổi t4 sang t5", [19, 20, 21, 22, 23, 24, 26, 27, 28, 29, 30, 31], "09:00"],
	["nghỉ mai", span(19, 31), "09:00"],
	["bỏ buổi cuối", span(18, 30), "09:00"],
	["bỏ buổi đầu", span(19, 31), "09:00"],
	["tất cả 19h", span(18, 31), "19:00"],
	["tất cả chiều", span(18, 31), "13:00"],
	["xóa các buổi sau", [18], "09:00"],
])("a daily series, %s", async (line, days, clock) => {
	await make("FREQ=DAILY;COUNT=14");
	const { msg, now } = await after(line);
	expect([msg, now.map(nth), [...new Set(now.map((s) => local(s).slice(6)))]]).toEqual(["", days, [clock]]);
});

it.each<[string, number[]]>([
	["tất cả lùi 1 ngày", [19, 21, 24, 26, 28, 31]],
	["tất cả sang tuần sau", [25, 27, 30, 32, 34, 37]],
	["tất cả hoãn 1 tuần", [25, 27, 30, 32, 34, 37]],
	["cách tuần", [18, 20, 30]],
])("Monday, Wednesday and Friday, %s", async (line, days) => {
	await make("FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6");
	const { msg, now } = await after(line);
	expect([msg, now.map(nth)]).toEqual(["", days]);
});

it("a change for some days leaves the sittings before them", async () => {
	await make("FREQ=DAILY;COUNT=14");
	const { now } = await after("từ 22/11 đến 24/11 20h");
	expect(now.map((s) => [nth(s), local(s).slice(6)])).toEqual(span(18, 31).map((d) => [d, d >= 22 && d <= 24 ? "20:00" : "09:00"]));
});

it.each(["tất cả tuần sau", "t2 19h, t4 20h", "xóa tất cả", "mai"])("a daily series, %s: nothing is saved, and the sheet says why", async (line) => {
	await make("FREQ=DAILY;COUNT=14");
	const { msg, now } = await after(line);
	expect(msg).toMatch(/unclear|full|same/);
	expect(now.map(local)).toEqual(span(18, 31).map((d) => `${d > 30 ? `12-0${d - 30}` : `11-${d}`}T09:00`));
	expect(mockToast).not.toHaveBeenCalled();
});

// One event on Wed 18/11 at 09:00, no deadline.
it.each<[string, string, number]>([
	["tối", "11-18T21:00", 60],
	["chiều mai", "11-18T13:00", 60],
	["dời sang tối", "11-18T21:00", 60],
	["sau 17h", "11-18T17:00", 60],
	["trước 9h", "11-18T08:00", 60],
	["tối nay", "11-17T21:00", 60],
	["tối t6", "11-20T21:00", 60],
	["930", "11-18T09:30", 60],
	["2 tiếng nữa", "11-17T12:00", 60],
	["dài hơn", "11-18T09:00", 90],
	["ngắn hơn 15p", "11-18T09:00", 45],
	["đổi t4 thành t5", "11-19T09:00", 60],
	["chuyển sang t6", "11-20T09:00", 60],
])("one event, %s", async (line, start, minutes) => {
	await make();
	const { msg, now } = await after(line);
	expect([msg, now.map((s) => [local(s), s.durationMinutes])]).toEqual(["", [[start, minutes]]]);
});

it.each(["hôm nay", "học lý 8h tối", "nghỉ tết", "quan trọng", "until dec 5", "hàng tuần"])("one event, %s: it stays, and the sheet says why", async (line) => {
	await make();
	const { msg, now } = await after(line);
	expect([!!msg, now.map(local)]).toEqual([true, ["11-18T09:00"]]);
});

it("a name, a note and no deadline", async () => {
	await make(undefined, undefined, { type: "TASK", deadline: "2026-11-24T16:59:00.000Z" });
	const { msg, now } = await after("đổi thành ôn lý", "ghi chú mang laptop, 2 cuốn vở", "bỏ hạn");
	expect(msg).toBe("");
	expect(now[0]).toMatchObject({ title: "Ôn lý", deadline: null });
	expect(now[0].note).toContain("mang laptop, 2 cuốn vở");
});
