import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { createRef } from "react";
import { OptionSheet, type OptionSheetHandle } from "@/components/settings/option-sheet";

jest.mock("@/components/ui/flag", () => ({ RoundFlag: () => null }));
const mockDismiss = jest.fn();
jest.mock("@/components/home/overlay-sheet", () => {
	const { useImperativeHandle } = jest.requireActual("react");
	return {
		OverlaySheet: ({ ref, children }: { ref: never; children: unknown }) => {
			useImperativeHandle(ref, () => ({ dismiss: mockDismiss }));
			return children;
		},
	};
});

const frames: FrameRequestCallback[] = [];
const nextFrame = () => act(async () => frames.splice(0).forEach((f) => f(0)));
beforeEach(() => {
	frames.length = 0;
	jest.clearAllMocks();
	jest.spyOn(globalThis, "requestAnimationFrame").mockImplementation((f) => frames.push(f));
});
afterEach(() => jest.restoreAllMocks());

const OPTIONS = [
	{ value: "a", label: "A" },
	{ value: "b", label: "B" },
];

it("a pick is ticked and the sheet leaves before the choice is applied", async () => {
	const onSelect = jest.fn();
	const ref = createRef<OptionSheetHandle>();
	await render(<OptionSheet ref={ref} title="Pick" options={OPTIONS} value="a" onSelect={onSelect} />);
	await act(async () => ref.current?.open());
	await nextFrame();
	await fireEvent.press(screen.getByText("B"));
	expect(screen.getAllByRole("radio").map((r) => r.props.accessibilityState.checked)).toEqual([false, true]);
	expect(mockDismiss).toHaveBeenCalledTimes(1);
	expect(onSelect).not.toHaveBeenCalled();
	await nextFrame();
	expect(onSelect).toHaveBeenCalledWith("b");
});

it("a searched list opens on a skeleton and reads its rows after the first frame", async () => {
	const results = jest.fn(() => ({ options: OPTIONS }));
	const ref = createRef<OptionSheetHandle>();
	await render(<OptionSheet ref={ref} title="Pick" options={[]} search={{ placeholder: "Search", results }} value="a" onSelect={() => {}} />);
	await act(async () => ref.current?.open());
	expect(screen.getByTestId("options.skeleton")).toBeTruthy();
	expect(results).not.toHaveBeenCalled();
	await nextFrame();
	expect(screen.getByText("A")).toBeTruthy();
});
