// A repeating item, edited from its sheet over the real server: one sitting or the series, in words or by taps.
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
jest.mock("@/hooks/use-remove-sessions", () => ({ useRemoveSessions: () => jest.fn() }));
jest.mock("@/components/ui/type-badge", () => ({ TypeBadge: () => null }));
jest.mock("@/components/home/edit-line", () => {
	const { TextInput } = jest.requireActual("react-native");
	return { EditLine: ({ onSubmit }: { onSubmit: (x: string, via: "typed") => void }) => <TextInput testID="line" onSubmitEditing={(e: { nativeEvent: { text: string } }) => onSubmit(e.nativeEvent.text, "typed")} /> };
});

const tz = "Asia/Saigon";
const settle = (ms = 1000) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
const rows = async () => {
	const all = await listSessionsSpan(new Date("2026-11-17T00:00:00Z"), new Date("2027-03-20T00:00:00Z"));
	return all.filter((s) => s.type === "DND").sort((a, b) => (a.scheduledStartTime as string).localeCompare(b.scheduledStartTime as string));
};
const local = (s: Session) => new Date(Date.parse(s.scheduledStartTime as string) + 7 * 3600_000).toISOString();
const days = (list: Session[]) => list.map((s) => local(s).slice(5, 10));

let list: Session[];
const onClose = jest.fn();
async function open(at = 0) {
	list = await rows();
	const view = await render(<EditSheet session={list[at]} sessions={list} tz={tz} now={new Date()} onPreview={() => {}} onMoved={() => {}} onClose={onClose} />);
	return view;
}
const say = async (text: string) => {
	await fireEvent(screen.getByTestId("line"), "submitEditing", { nativeEvent: { text } });
	await settle();
};
const save = async () => {
	await fireEvent.press(screen.getByText(t("Save")));
	await settle();
};

beforeEach(async () => {
	jest.clearAllMocks();
	const s = await localServer();
	await s.prisma.session.deleteMany({ where: {} });
	// Daily from tomorrow, Wed 18/11, 06:00, for ten days.
	await createSession({ type: "DND", title: "Chạy bộ", durationMinutes: 30, scheduledStartTime: "2026-11-17T23:00:00.000Z", rrule: "FREQ=DAILY;COUNT=10" } as never);
});

const rename = async (to: string) => {
	const title = screen.getByLabelText(t("Title"));
	await fireEvent.changeText(title, to);
	await settle();
	expect((await rows()).map((s) => s.title)).toEqual(Array(10).fill("Chạy bộ"));
	expect(screen.queryByTestId("edit.reach")).toBeNull();
	await fireEvent(title, "blur");
};

it("a renamed sitting asks on blur; the whole series takes it, and Undo gives it back", async () => {
	const view = await open(2);
	await rename("Chạy bền");
	await fireEvent.press(screen.getByTestId("edit.reach.all"));
	await settle();
	expect((await rows()).map((s) => s.title)).toEqual(Array(10).fill("Chạy bền"));
	await act(async () => mockToast.mock.lastCall[0].action.onPress());
	await settle();
	expect((await rows()).map((s) => s.title)).toEqual(Array(10).fill("Chạy bộ"));
	await view.unmount();
});

it("or this one only; closed without an answer, it is this one too", async () => {
	let view = await open(2);
	await rename("Chạy bền");
	await fireEvent.press(screen.getByTestId("edit.reach.one"));
	await settle();
	expect((await rows()).filter((s) => s.title === "Chạy bền").map((s) => s.id)).toEqual([list[2].id]);
	await view.unmount();
	view = await open(3);
	await fireEvent.changeText(screen.getByLabelText(t("Title")), "Đi bộ");
	await fireEvent.press(screen.getByTestId("edit.close"));
	expect(onClose).not.toHaveBeenCalled();
	expect(screen.getByTestId("edit.reach")).toBeTruthy();
	await fireEvent.press(screen.getByTestId("edit.close"));
	expect(onClose).toHaveBeenCalledTimes(1);
	await view.unmount();
	await settle();
	expect((await rows()).filter((s) => s.title === "Đi bộ").map((s) => s.id)).toEqual([list[3].id]);
});

it("words change the rule: an end, days left out, and Undo", async () => {
	const view = await open();
	await say("chỉ lặp lại 1 tuần thôi");
	await say("trừ chủ nhật");
	await save();
	expect(days(await rows())).toEqual(["11-18", "11-19", "11-20", "11-21", "11-23", "11-24"]);
	await act(async () => mockToast.mock.lastCall[0].action.onPress());
	await settle();
	expect(await rows()).toHaveLength(10);
	await view.unmount();
});

it("a new time asks too: this one by default, or the series", async () => {
	let view = await open(1);
	await say("7h sáng");
	expect(screen.getByTestId("edit.reach")).toBeTruthy();
	await save();
	expect((await rows()).map((s) => local(s).slice(11, 16))).toEqual(["06:00", "07:00", ...Array(8).fill("06:00")]);
	await view.unmount();
	view = await open(0);
	await say("8h sáng");
	await fireEvent.press(screen.getByTestId("edit.reach.all"));
	await save();
	const at = (await rows()).map((s) => local(s).slice(11, 16));
	// The sitting moved by hand to 07:00 keeps its own time.
	expect(at).toEqual(["08:00", "07:00", ...Array(8).fill("08:00")]);
	await view.unmount();
});

it("a tap made while another is on its way still lands", async () => {
	const view = await open();
	await settle();
	await fireEvent.press(screen.getByTestId("edit.repeat"));
	await fireEvent.press(screen.getByTestId("repeat.day.0"));
	await settle(451);
	await fireEvent.press(screen.getByTestId("repeat.day.6"));
	await settle(2000);
	// One line for the two taps, at their end.
	expect(screen.getAllByText(/8 buổi|8 sessions/).length).toBe(2);
	expect(screen.queryByText(/9 buổi|9 sessions/)).toBeNull();
	await save();
	expect(days(await rows())).toEqual(["11-18", "11-19", "11-20", "11-23", "11-24", "11-25", "11-26", "11-27"]);
	await view.unmount();
});

it("counts the sittings the calendar has not loaded", async () => {
	list = await rows();
	const view = await render(<EditSheet session={list[0]} sessions={list.slice(0, 3)} tz={tz} now={new Date()} onPreview={() => {}} onMoved={() => {}} onClose={onClose} />);
	await settle();
	await fireEvent.press(screen.getByTestId("edit.repeat"));
	expect(screen.getByTestId("repeat.count")).toHaveTextContent("10");
	await view.unmount();
});

it("taps change it: a weekday off, one session fewer, and a preset end", async () => {
	const view = await open();
	await fireEvent.press(screen.getByTestId("edit.repeat"));
	await fireEvent.press(screen.getByTestId("repeat.day.0"));
	expect(screen.getByTestId("repeat.count")).toHaveTextContent("9");
	await fireEvent.press(screen.getByTestId("repeat.end.1w"));
	expect(screen.getByTestId("repeat.count")).toHaveTextContent("6");
	await fireEvent.press(screen.getByTestId("repeat.count.less"));
	expect(screen.getByTestId("repeat.count")).toHaveTextContent("5");
	await settle();
	await save();
	expect(days(await rows())).toEqual(["11-18", "11-19", "11-20", "11-21", "11-23"]);
	await view.unmount();
});

it("warns before a series lands on a class; Save anyway saves it", async () => {
	await createSession({ type: "LECTURE", title: "Giải tích", durationMinutes: 90, scheduledStartTime: "2026-11-20T00:30:00.000Z" } as never); // Fri 07:30
	const view = await open();
	await say("tất cả 8h");
	await save();
	expect(screen.getByTestId("edit.msg.clash")).toHaveTextContent(/Giải tích.*07:30/);
	expect((await rows()).map((s) => local(s).slice(11, 16))).toEqual(Array(10).fill("06:00"));
	expect(onClose).not.toHaveBeenCalled();
	await fireEvent.press(screen.getByText(t("Save anyway")));
	await settle();
	expect((await rows()).map((s) => local(s).slice(11, 16))).toEqual(Array(10).fill("08:00"));
	await view.unmount();
});

it("a single sitting moved onto an exam warns too, and a free hour does not", async () => {
	await createSession({ type: "EXAM", title: "Thi Lý", durationMinutes: 90, scheduledStartTime: "2026-11-18T06:00:00.000Z" } as never); // Wed 13:00
	const view = await open();
	await say("14h");
	await save();
	expect(screen.getByTestId("edit.msg.clash")).toBeTruthy();
	await say("15h");
	expect(screen.queryByTestId("edit.msg.clash")).toBeNull();
	await save();
	expect(onClose).toHaveBeenCalled();
	expect(local((await rows())[0]).slice(0, 16)).toBe("2026-11-18T15:00");
	await view.unmount();
});

it("a late series moved to 1h sáng goes to the night it runs into", async () => {
	const s = await localServer();
	await s.prisma.session.deleteMany({ where: {} });
	await createSession({ type: "DND", title: "Trực", durationMinutes: 30, scheduledStartTime: "2026-11-18T16:30:00.000Z", rrule: "FREQ=DAILY;COUNT=3" } as never); // Wed 23:30
	const view = await open();
	await say("tất cả 1h sáng");
	await save();
	expect((await rows()).map((x) => local(x).slice(5, 16))).toEqual(["11-19T01:00", "11-20T01:00", "11-21T01:00"]);
	await view.unmount();
});
