// Moving the other tasks to make room for a new one: cancelling mid-move puts them back and places nothing.
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { listSessionsSpan, updateSession } from "@/api/tasks";
import { type Found, useClash } from "@/hooks/use-clash";
import { NEW_ID } from "@/lib/home/clash";
import type { Session } from "@/shared";

jest.mock("@/api/tasks", () => ({ listSessionsSpan: jest.fn(), updateSession: jest.fn() }));
jest.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: jest.fn() }) }));

const OLD = "2000-01-01T00:00:00.000Z";
const session = (id: string): Session => ({ id, title: id, scheduledStartTime: OLD, durationMinutes: 60 }) as unknown as Session;

/** Two tasks to move, then the new one; the pick's spans are the plan. */
const found = {
	clash: {
		tasks: [{ id: "a", isNew: false }, { id: "b", isNew: false }, { id: NEW_ID, isNew: true }],
		out: { plans: { split: [[540, 600], [600, 660], [660, 720]] } },
	},
	sheet: {},
} as unknown as Found;

beforeEach(() => {
	jest.clearAllMocks();
	(listSessionsSpan as jest.Mock).mockResolvedValue([session("a"), session("b")]);
	(updateSession as jest.Mock).mockResolvedValue({});
});

it("a save that lands after Cancel puts the moved task back and places nothing", async () => {
	const hook = await renderHook(() => useClash("Asia/Saigon", true));
	await waitFor(() => expect(hook.result.current.ready).toBe(true));
	let release!: () => void;
	(updateSession as jest.Mock).mockImplementationOnce(() => new Promise((r) => (release = () => r({}))));
	let live = true;
	const place = jest.fn();
	let done!: Promise<void>;
	act(() => {
		done = hook.result.current.apply(found, "split", () => live, place);
	});
	// Cancel is pressed while the first move is still on its way.
	live = false;
	await act(async () => {
		release();
		await done;
	});
	expect(place).not.toHaveBeenCalled();
	// The first task's move, then its restore; the second task was never moved.
	expect(updateSession).toHaveBeenCalledTimes(2);
	expect(updateSession).toHaveBeenLastCalledWith("a", { scheduledStartTime: OLD, durationMinutes: 60 });
});
