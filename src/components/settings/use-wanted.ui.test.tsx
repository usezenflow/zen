import { act, renderHook } from "@testing-library/react-native";
import { useWanted } from "@/components/settings/use-wanted";

it("shows the tap at once, saves in order, and goes back when the last save fails", async () => {
	const { result } = await renderHook(() => useWanted(false));
	const ran: string[] = [];
	let finish = () => {};
	await act(async () => result.current[1](true, () => new Promise<void>((r) => ((finish = r), ran.push("on")))));
	expect(result.current[0]).toBe(true);
	await act(async () => result.current[1](true, async () => {
		ran.push("again");
		throw new Error("refused");
	}));
	expect(ran).toEqual(["on"]);
	expect(result.current[0]).toBe(true);
	await act(async () => finish());
	expect(ran).toEqual(["on", "again"]);
	expect(result.current[0]).toBe(false);
});
