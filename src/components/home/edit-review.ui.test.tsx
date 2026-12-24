// A change is swiped off the review as a task is off the day; what only follows from it is not.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { EditReview } from "@/components/home/edit-review";

jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
let mockPan: { config: { enabled?: boolean }; handlers: { onEnd: (e: { translationX: number }) => void } };
jest.mock("react-native-gesture-handler", () => ({
	...jest.requireActual("react-native-gesture-handler"),
	GestureDetector: ({ gesture, children }: { gesture: typeof mockPan; children: unknown }) => ((mockPan = gesture), children),
}));
jest.mock("@/components/ui/type-badge", () => ({ TypeBadge: () => null }));

const onDrop = jest.fn();
const open = (droppable: boolean) =>
	render(
		<EditReview title="a" changes={[{ field: "due", now: "Due T7 26/12", was: null }]} repeat={null} moved={[]} onBack={() => {}} onDiscard={() => {}} onSave={() => {}} onDrop={onDrop} droppable={() => droppable} />,
	);
const swipe = (translationX: number) => mockPan.handlers.onEnd({ translationX });

beforeEach(() => onDrop.mockClear());

it("a long swipe drops the change, a short one does not", async () => {
	await open(true);
	swipe(-60);
	expect(onDrop).not.toHaveBeenCalled();
	swipe(-120);
	expect(onDrop).toHaveBeenCalledWith("due");
});

it("a screen reader has Delete on the row", async () => {
	await open(true);
	await fireEvent(screen.getByLabelText("Due T7 26/12"), "accessibilityAction", { nativeEvent: { actionName: "delete" } });
	expect(onDrop).toHaveBeenCalledWith("due");
});

it("a line the student did not say stays", async () => {
	await open(false);
	expect(mockPan.config.enabled).toBe(false);
	expect(screen.getByLabelText("Due T7 26/12").props.accessibilityActions).toBeUndefined();
});
