import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { createRef } from "react";
import { Modal, Text } from "react-native";
import { OverlaySheet, type OverlaySheetHandle } from "@/components/home/overlay-sheet";
import { Button } from "@/components/ui/button";

// The shared mock hands out a new value per render; the sheet needs one that lasts.
jest.mock("react-native-reanimated", () => {
	const real = jest.requireActual("../../../test/mocks/reanimated");
	const { useRef } = jest.requireActual("react");
	return { ...real, __esModule: true, useSharedValue: (init: unknown) => useRef(real.makeMutable(init)).current };
});
jest.mock("react-native/Libraries/Modal/Modal", () => ({ __esModule: true, default: jest.fn(({ children }) => children) }));

jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));

jest.mock("react-native-gesture-handler", () => {
	const pan = { onChange: () => pan, onEnd: () => pan };
	const pass = ({ children }: { children: unknown }) => children;
	return { Gesture: { Pan: () => pan }, GestureDetector: pass, GestureHandlerRootView: pass };
});

const modal = () => (Modal as unknown as jest.Mock).mock.lastCall[0];

it("closed from code: onClose waits for the window to go, and fires once", async () => {
	const onClose = jest.fn();
	const sheet = createRef<OverlaySheetHandle>();
	const view = await render(
		<OverlaySheet ref={sheet} onClose={onClose}>
			<Text>body</Text>
		</OverlaySheet>,
	);
	await act(async () => {
		sheet.current?.dismiss();
		sheet.current?.dismiss();
	});
	expect(modal().visible).toBe(false);
	expect(onClose).not.toHaveBeenCalled();
	await act(async () => modal().onDismiss());
	await view.unmount();
	expect(onClose).toHaveBeenCalledTimes(1);
});

it("unmounted half-way out still reports once; unmounted while open reports nothing", async () => {
	const onClose = jest.fn();
	const sheet = createRef<OverlaySheetHandle>();
	const el = (
		<OverlaySheet ref={sheet} onClose={onClose}>
			<Text>body</Text>
		</OverlaySheet>
	);
	await (await render(el)).unmount();
	expect(onClose).not.toHaveBeenCalled();
	const view = await render(el);
	await act(async () => sheet.current?.dismiss());
	await view.unmount();
	expect(onClose).toHaveBeenCalledTimes(1);
});

it("a disabled button mutes its icon and ignores presses", async () => {
	const seen: (string | undefined)[] = [];
	const Icon = ({ color }: { color?: string }) => {
		seen.push(color);
		return null;
	};
	const onPress = jest.fn();
	await render(
		<Button testID="b" disabled onPress={onPress}>
			<Icon color="#141413" />
		</Button>,
	);
	expect(seen.at(-1)).toBe("#66625A");
	await fireEvent.press(screen.getByTestId("b"));
	expect(onPress).not.toHaveBeenCalled();
});
