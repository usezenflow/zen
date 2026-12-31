// The week header's glyphs under each day: what they stand for, and what is left to the dot.
import type { Session } from "@/shared";
import { render, screen, within } from "@testing-library/react-native";
import { DayStrip } from "@/components/home/day-strip";

// Reanimated's mock has no useEvent, which the real detector needs.
jest.mock("react-native-gesture-handler", () => ({
	...jest.requireActual("react-native-gesture-handler"),
	GestureDetector: ({ children }: { children: unknown }) => children,
}));
jest.mock("@/components/Icons", () => {
	const { Text } = jest.requireActual("react-native");
	return { UiIcon: ({ name }: { name: string }) => <Text>{name}</Text> };
});

const MONDAY = new Date(2027, 0, 4);
const session = (id: string, type: Session["type"], completedAt: string | null = null) => ({ id, type, title: id, completedAt, prepForSessionId: null }) as Session;
const byDay = new Map([
	["2027-01-04", [session("a", "LECTURE"), session("b", "ASSIGNMENT"), session("c", "TASK")]],
	["2027-01-05", [session("d", "ASSIGNMENT", "2027-01-03T00:00:00Z")]],
	["2027-01-06", [{ ...session("e", "ASSIGNMENT"), scheduledStartTime: "2027-01-06T02:00:00Z", deadline: "2027-01-08T16:59:00Z" }]],
	["2027-01-07", [session("f", "TASK"), session("g", "ASSIGNMENT"), session("h", "LECTURE"), session("i", "EXAM")]],
]);
const strip = (view: "week" | "month") => render(<DayStrip view={view} selected={MONDAY} today={MONDAY} byDay={byDay} onPick={() => {}} />);
/** The day in the page on show; the hidden week or month draws it too. */
const day = (key: string) => screen.getByTestId(`day.${key}`);

it("a day with a class and an open assignment shows both icons, and counts only the rest", async () => {
	await strip("week");
	expect(within(day("2027-01-04")).getByText("book")).toBeTruthy();
	expect(within(day("2027-01-04")).getByText("page")).toBeTruthy();
	expect(day("2027-01-04").props.accessibilityLabel).toMatch(/Lịch học, Hạn, 1 việc$/);
});

it("a day to work on an assignment due later counts as work, not as due", async () => {
	await strip("week");
	expect(within(day("2027-01-06")).queryByText("page")).toBeNull();
	expect(day("2027-01-06").props.accessibilityLabel).toMatch(/tháng 01, 1 việc$/);
});

it("draws three marks at most, the exam first, and still says them all", async () => {
	await strip("week");
	expect(within(day("2027-01-07")).getAllByText(/^(cap|sun|book|page)$/).map((n) => n.props.children)).toEqual(["cap", "book", "page"]);
	expect(within(day("2027-01-07")).queryByTestId("dot")).toBeNull();
	expect(within(day("2027-01-04")).getByTestId("dot")).toBeTruthy();
	expect(day("2027-01-07").props.accessibilityLabel).toMatch(/Lịch học, Hạn, 1 việc$/);
});

it("a handed-in assignment leaves no icon", async () => {
	await strip("week");
	expect(within(day("2027-01-05")).queryByText("page")).toBeNull();
});

it("the month keeps one dot for classes and assignments", async () => {
	await strip("month");
	expect(within(day("2027-01-04")).queryByText("book")).toBeNull();
	expect(day("2027-01-04").props.accessibilityLabel).toMatch(/, 3 việc$/);
});
