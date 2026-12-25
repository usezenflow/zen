// "thêm 1 buổi tối nay" on an item's sheet, over the real server: new sessions beside it, the item stays put.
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
const hourOf = (s: Session) => Number(local(s).slice(6, 8));
const undo = async () => {
	await act(async () => mockToast.mock.lastCall[0].action.onPress());
	await settle();
};

let list: Session[];
const onPreview = jest.fn();
const onMoved = jest.fn();
async function open(at = 0) {
	list = await rows();
	return render(<EditSheet session={list[at]} sessions={list} tz="Asia/Saigon" now={new Date()} onPreview={onPreview} onMoved={onMoved} onClose={() => {}} />);
}
const say = async (text: string) => {
	await fireEvent(screen.getByTestId("line"), "submitEditing", { nativeEvent: { text } });
	await settle();
};
const save = async () => {
	await fireEvent.press(screen.getByText(t("Save")));
	await settle();
};
/** Says each line on the first row, saves, and returns what is there after. */
async function after(...lines: string[]) {
	const view = await open();
	for (const line of lines) await say(line);
	await save();
	await view.unmount();
	return rows();
}

beforeEach(async () => {
	jest.clearAllMocks();
	const s = await localServer();
	await s.prisma.session.deleteMany({ where: {} });
});
const wipe = async () => void (await (await localServer()).prisma.session.deleteMany({ where: {} }));

describe("a task", () => {
	// Tomorrow, Wed 18/11, 09:00, due in a week.
	beforeEach(() =>
		createSession({ type: "TASK", title: "Ôn CSDL", location: "B1", durationMinutes: 60, deadline: "2026-11-24T16:59:00.000Z", scheduledStartTime: "2026-11-18T02:00:00.000Z" } as never),
	);
	afterEach(wipe);

	it.each(["Them 1 buoi toi nay", "+1 buổi tối nay", "tối nay thêm 1 buổi", "add 1 session tonight"])("%s: one more tonight, the task where it was, and Undo", async (line) => {
		const got = await after(line);
		expect(got).toHaveLength(2);
		const [added, was] = got;
		expect(dayOf(added)).toBe("11-17");
		expect(hourOf(added)).toBeGreaterThanOrEqual(18);
		expect(local(was)).toBe("11-18T09:00");
		expect(added).toMatchObject({ type: "TASK", title: "Ôn CSDL", location: "B1", durationMinutes: 60, planGroupId: was.id });
		expect(was.planGroupId).toBe(was.id);
		expect(onMoved.mock.calls[0][0].get(added.id)).toBeNull();
		await undo();
		expect((await rows()).map((s) => s.id)).toEqual([was.id]);
	});

	it("shows the new session before Save, and nothing is written", async () => {
		const view = await open();
		await say("thêm 1 buổi 8h tối nay 90 phút");
		expect(screen.getByTestId("edit.said")).toHaveTextContent(/1.*17\/11 20:00/);
		expect(onPreview.mock.lastCall[0]).toMatchObject([{ id: "new:0", scheduledStartTime: "2026-11-17T13:00:00.000Z", durationMinutes: 90 }]);
		expect(await rows()).toHaveLength(1);
		await view.unmount();
	});

	it("spreads a count over the days said, at the length said", async () => {
		const got = (await after("thêm 3 buổi tối tuần sau, mỗi buổi 45 phút")).slice(1);
		expect(got).toHaveLength(3);
		expect(new Set(got.map(dayOf)).size).toBe(3);
		for (const s of got) {
			expect(dayOf(s) >= "11-23" && dayOf(s) <= "11-29").toBe(true);
			expect(hourOf(s)).toBeGreaterThanOrEqual(18);
			expect(s.durationMinutes).toBe(45);
		}
	});

	it("adds two in one evening apart from each other, and one on each day named", async () => {
		const [a, b] = await after("thêm 2 buổi tối nay");
		expect([dayOf(a), dayOf(b)]).toEqual(["11-17", "11-17"]);
		expect(Date.parse(b.scheduledStartTime as string)).toBeGreaterThanOrEqual(Date.parse(a.scheduledStartTime as string) + 60 * 60_000);
		const got = await after("thêm buổi t6 và t7 lúc 19h");
		expect(got.map(local).filter((x) => x.endsWith("19:00")).slice(-2)).toEqual(["11-20T19:00", "11-21T19:00"]);
	});

	it("adds, takes back and changes the task in lines and in one line", async () => {
		const got = await after("thêm 2 buổi 20h t6 và t7", "bớt 1 buổi", "tên là Ôn SQL");
		expect(got.map((s) => [local(s), s.title])).toEqual([["11-18T09:00", "Ôn SQL"], ["11-20T20:00", "Ôn CSDL"]]);
		const more = await after("bớt 1 buổi t6, thêm 1 buổi 20h cn");
		await settle(6000);
		expect((await rows()).map(local)).toEqual(["11-18T09:00", "11-22T20:00"]);
		expect(more).toHaveLength(3); // the drop waits out the Undo
	});

	it("says so when nothing is there to drop, or the last one would go", async () => {
		const view = await open();
		await say("bớt 1 buổi t6");
		expect(screen.getByTestId("edit.msg.none")).toBeTruthy();
		await say("bớt 1 buổi");
		expect(screen.getByTestId("edit.msg.last")).toBeTruthy();
		await say("thêm 1 buổi 8h sáng nay");
		expect(screen.getByTestId("edit.msg.full")).toBeTruthy();
		await view.unmount();
	});
});

describe("a repeat", () => {
	// Daily from tomorrow, Wed 18/11, 06:00, for five days.
	beforeEach(() => createSession({ type: "DND", title: "Chạy bộ", durationMinutes: 30, scheduledStartTime: "2026-11-17T23:00:00.000Z", rrule: "FREQ=DAILY;COUNT=5" } as never));
	afterEach(wipe);
	const own = ["11-18T06:00", "11-19T06:00", "11-20T06:00", "11-21T06:00", "11-22T06:00"];

	it("takes one more tonight without moving or growing the rest", async () => {
		const got = await after("Them 1 buoi toi nay");
		expect(got).toHaveLength(6);
		expect(got.slice(1).map(local)).toEqual(own);
		expect(dayOf(got[0])).toBe("11-17");
		expect(got[0]).toMatchObject({ type: "DND", seriesId: got[1].seriesId, durationMinutes: 30 });
	});

	it("grows by its days with no day said, at the time or length said", async () => {
		expect((await after("thêm 2 buổi")).map(local)).toEqual([...own, "11-25T06:00", "11-26T06:00"]); // Wednesday to Sunday
		expect((await after("thêm 1 buổi 7h tối 45 phút")).at(-1)).toMatchObject({ scheduledStartTime: "2026-11-27T12:00:00.000Z", durationMinutes: 45 });
	});

	it("keeps its own time on a day it is not on, and drops the day said", async () => {
		expect((await after("thêm 1 buổi 24/11")).map(local)).toEqual([...own, "11-24T06:00"]);
		await after("bỏ buổi t6 này");
		await settle(6000);
		expect((await rows()).map(local)).toEqual([...own.filter((d) => !d.startsWith("11-20")), "11-24T06:00"]);
	});
});
