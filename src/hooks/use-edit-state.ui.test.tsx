// Which rows a saved line reports as moved, and that an undo takes the tag back.
import { act, renderHook } from "@testing-library/react-native";
import { editText } from "@/api/nlu";
import { patchSeries, previewEdit, undoPlan, updateSession } from "@/api/tasks";
import { movedIds, useEditState } from "@/hooks/use-edit-state";
import { t } from "@/lib/i18n";
import type { Session } from "@/shared";

const mockToast = jest.fn();
jest.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: mockToast }) }));
jest.mock("@/hooks/use-offline", () => ({ useOffline: () => false }));
jest.mock("@/hooks/use-remove-sessions", () => ({ useRemoveSessions: () => jest.fn() }));
jest.mock("@/components/ui/type-badge", () => ({ TypeBadge: () => null }));
jest.mock("@/api/nlu", () => ({ editText: jest.fn() }));
jest.mock("@/api/tasks", () => ({ listSessionsSpan: jest.fn(async () => []), previewSeries: jest.fn(async () => []), previewEdit: jest.fn(), updateSession: jest.fn(), undoPlan: jest.fn(async () => {}), patchSeries: jest.fn(), getSessionDetails: jest.fn(async () => ({ seriesSessions: [] })) }));

const row = (id: string, start: string, over: Partial<Session> = {}) =>
	({ id, title: id, type: "TASK", source: "USER", scheduledStartTime: start, durationMinutes: 60, deadline: null, note: null, location: null, ...over }) as unknown as Session;
const A = "2026-11-17T07:00:00.000Z", B = "2026-11-17T09:00:00.000Z", C = "2026-11-17T11:00:00.000Z";
const mocked = (f: unknown) => f as jest.Mock;

async function save(fields: object, after: Session, moved: object[] = []) {
	mocked(editText).mockResolvedValue(fields);
	mocked(previewEdit).mockResolvedValue({ session: after, moved, late: false });
	mocked(updateSession).mockResolvedValue({ ...after, planId: moved.length ? "p" : null });
	const onMoved = jest.fn(), onClose = jest.fn();
	const props = { session: row("a", A), sessions: [row("a", A), row("b", B)], tz: "Asia/Saigon", now: new Date("2026-11-17T03:00:00Z"), onPreview: jest.fn(), onMoved, onClose };
	const { result } = await renderHook(() => useEditState(props));
	await act(() => result.current.submit("line"));
	await act(() => result.current.save());
	expect(onClose).toHaveBeenCalledTimes(1);
	return onMoved;
}

it("a new length moves nothing", async () => {
	expect(await save({ len: 90 }, row("a", A, { durationMinutes: 90 }))).not.toHaveBeenCalled();
});

it("a new time reports the row and what moved with it, at their old starts; Undo reverts both", async () => {
	const onMoved = await save({ shift: { minutes: 120 } }, row("a", B), [{ id: "b", title: "b", type: "TASK", from: B, to: C }]);
	const from = onMoved.mock.calls[0][0];
	expect([...from]).toEqual([["a", A], ["b", B]]);
	expect([...movedIds([row("a", B), row("b", C), row("c", C)], from)]).toEqual(["a", "b"]);
	await act(async () => mockToast.mock.lastCall[0].action.onPress());
	expect(undoPlan).toHaveBeenCalledWith("p");
	expect(updateSession).toHaveBeenLastCalledWith("a", { scheduledStartTime: A });
	expect(movedIds([row("a", A), row("b", B)], from).size).toBe(0);
});

it("a follow-up is new: it and the rows split off it are tagged", () => {
	expect([...movedIds([row("f", A), row("g", B, { planGroupId: "f" }), row("h", C)], new Map([["f", null]]))]).toEqual(["f", "g"]);
});

it("a change swiped off the review is not saved; the last one takes the review with it", async () => {
	const DUE = "2026-11-18T16:59:00.000Z";
	mocked(editText).mockResolvedValue({ len: 90, deadline: "2026-11-18 23:59", location: "B1" });
	mocked(previewEdit).mockImplementation(async (_id: string, patch: Partial<Session>) => ({ session: row("a", A, patch), moved: [], late: false }));
	mocked(updateSession).mockResolvedValue({ ...row("a", A), planId: null });
	const props = { session: row("a", A), sessions: [row("a", A)], tz: "Asia/Saigon", now: new Date("2026-11-17T03:00:00Z"), onPreview: jest.fn(), onMoved: jest.fn(), onClose: jest.fn() };
	const { result } = await renderHook(() => useEditState(props));
	await act(() => result.current.submit("90 phút, hạn mai, ở B1"));
	await act(async () => result.current.openReview());
	expect(result.current.changes.map((c) => c.field)).toEqual(["when", "due", "place"]);
	await act(() => result.current.drop("when"));
	expect(result.current.changes.map((c) => c.field)).toEqual(["due", "place"]);
	await act(() => result.current.drop("place"));
	expect(result.current.review).toBe(true);
	mocked(updateSession).mockClear();
	await act(() => result.current.save());
	expect(updateSession).toHaveBeenCalledWith("a", { deadline: DUE });
	await act(() => result.current.drop("due"));
	expect(result.current.review).toBe(false);
	expect(result.current.pending).toBeNull();
});

it("a preview with no room before the deadline waits until it is kept late", async () => {
	mocked(editText).mockResolvedValue({ len: 90 });
	mocked(previewEdit).mockResolvedValue({ session: row("a", A, { durationMinutes: 90 }), moved: [], late: true });
	const props = { session: row("a", A), sessions: [row("a", A)], tz: "Asia/Saigon", now: new Date("2026-11-17T03:00:00Z"), onPreview: jest.fn(), onMoved: jest.fn(), onClose: jest.fn() };
	const { result } = await renderHook(() => useEditState(props));
	await act(() => result.current.submit("90 phút"));
	expect([result.current.msg, result.current.pending]).toEqual(["full", null]);
	await act(async () => result.current.keepLate());
	mocked(updateSession).mockClear();
	mocked(updateSession).mockResolvedValue({ ...row("a", A, { durationMinutes: 90 }), planId: null });
	await act(() => result.current.save());
	expect(updateSession).toHaveBeenCalledWith("a", { durationMinutes: 90 });
});

it("a failed save says so, and says more when what was saved cannot be put back", async () => {
	mocked(editText).mockResolvedValue({ time: 960 });
	mocked(previewEdit).mockResolvedValue({ session: row("a", B, { seriesId: "s" }), moved: [], late: false });
	mocked(patchSeries).mockResolvedValue({ planId: "p", was: [] });
	const own = row("a", A, { seriesId: "s", scheduledStartTime: A });
	const props = { session: own, sessions: [own, row("b", C, { seriesId: "s" })], tz: "Asia/Saigon", now: new Date("2026-11-17T03:00:00Z"), onPreview: jest.fn(), onMoved: jest.fn(), onClose: jest.fn() };
	for (const [undo, title] of [[async () => {}, "Couldn't save"], [async () => Promise.reject(new Error("no")), "Partly saved"]] as const) {
		mocked(undoPlan).mockImplementation(undo);
		mocked(updateSession).mockRejectedValue(new Error("no"));
		const { result, unmount } = await renderHook(() => useEditState(props));
		await act(() => result.current.submit("tất cả 16h, hạn mai"));
		mocked(previewEdit).mockResolvedValue({ session: row("a", B, { seriesId: "s", deadline: "2026-11-18T16:59:00.000Z" }), moved: [], late: false });
		mocked(editText).mockResolvedValue({ deadline: "2026-11-18 23:59" });
		await act(() => result.current.submit("hạn mai"));
		mockToast.mockClear();
		await act(() => result.current.save());
		expect(mockToast.mock.lastCall[0]).toMatchObject({ title: t(title), variant: "destructive" });
		mocked(editText).mockResolvedValue({ time: 960 });
		await unmount();
	}
});

it("a cleared deadline is a change to save", async () => {
	const own = row("a", A, { deadline: "2026-11-24T16:59:00.000Z" });
	mocked(editText).mockResolvedValue({ deadline: "" });
	mocked(previewEdit).mockImplementation(async (_id: string, patch: Partial<Session>) => ({ session: { ...own, ...patch }, moved: [], late: false }));
	const props = { session: own, sessions: [own], tz: "Asia/Saigon", now: new Date("2026-11-17T03:00:00Z"), onPreview: jest.fn(), onMoved: jest.fn(), onClose: jest.fn() };
	const { result } = await renderHook(() => useEditState(props));
	await act(() => result.current.submit("bỏ hạn"));
	expect(result.current.changes.map((c) => c.field)).toEqual(["due"]);
});

it("one sitting moved to another day is not dropped by a change of the whole series", async () => {
	const days = ["2026-11-18", "2026-11-20", "2026-11-23", "2026-11-25"].map((d, i) => row(`s${i}`, `${d}T02:00:00.000Z`, { seriesId: "x", type: "DND" }));
	mocked(editText).mockResolvedValue({ shift: { days: 1 } });
	mocked(previewEdit).mockImplementation(async (_id: string, patch: Partial<Session>) => ({ session: { ...days[1], ...patch }, moved: [], late: false }));
	const props = { session: days[1], sessions: days, tz: "Asia/Saigon", now: new Date("2026-11-17T03:00:00Z"), onPreview: jest.fn(), onMoved: jest.fn(), onClose: jest.fn() };
	const { result } = await renderHook(() => useEditState(props));
	await act(() => result.current.submit("lùi 1 ngày"));
	expect(result.current.changes.map((c) => c.field)).toEqual(["when"]);
	await act(() => result.current.submit("bỏ t4"));
	expect(result.current.msg).toBe("unclear");
	expect(result.current.changes.map((c) => c.field)).toEqual(["when"]);
});

it("Undo of a new deadline names the old start, which the server had moved", async () => {
	await save({ deadline: "2026-11-25 17:00" }, row("a", B));
	await act(async () => mockToast.mock.lastCall[0].action.onPress());
	expect(updateSession).toHaveBeenLastCalledWith("a", expect.objectContaining({ scheduledStartTime: A, durationMinutes: row("a", A).durationMinutes }));
});
