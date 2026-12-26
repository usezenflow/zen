// Undo runs once, however fast it is tapped.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import { ToastProvider, useToast } from "@/components/ui/toast";

// The swipe has no part in this, and its detector needs the native module.
jest.mock("react-native-gesture-handler", () => {
	const pan: object = new Proxy({}, { get: () => () => pan });
	const through = ({ children }: { children: unknown }) => children;
	return { Gesture: { Pan: () => pan }, GestureDetector: through, GestureHandlerRootView: through };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 0 }) }));
jest.mock("react-native-screens", () => ({ FullWindowOverlay: ({ children }: { children: unknown }) => children }));

const undo = jest.fn();
function Shows() {
	const { toast } = useToast();
	useEffect(() => void toast({ title: "Saved", persistent: true, action: { label: "Undo", onPress: undo } }), []);
	return null;
}

it("a second tap on Undo does nothing", async () => {
	const view = await render(
		<ToastProvider>
			<Shows />
		</ToastProvider>,
	);
	const button = screen.getByLabelText("Undo");
	await act(async () => {
		fireEvent.press(button);
		fireEvent.press(button);
	});
	expect(undo).toHaveBeenCalledTimes(1);
	await view.unmount();
});
