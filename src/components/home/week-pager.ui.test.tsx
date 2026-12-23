import { render, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import { WeekPager } from "./week-pager";

// Reanimated's mock has no useEvent, which the real detector needs; the direction does not depend on it.
jest.mock("react-native-gesture-handler", () => ({
	...jest.requireActual("react-native-gesture-handler"),
	GestureDetector: ({ children }: { children: unknown }) => children,
}));

const day = (n: number) => new Date(2026, 11, n);
const pager = (n: number) => (
	<WeekPager unit="day" at={day(n)} renderPage={(d) => <Text>{d.getDate()}</Text>} onPage={() => {}} />
);
const left = () => Number.parseInt(String(StyleSheet.flatten(screen.getByTestId("pager.current", { includeHiddenElements: true }).props.style).left), 10);

it("an earlier day comes in from the left, a later one from the right", async () => {
	await render(pager(23));
	const start = left();
	await screen.rerender(pager(22));
	expect(left()).toBe(start - 100);
	await screen.rerender(pager(25));
	expect(left()).toBe(start);
	await screen.rerender(pager(21));
	expect(left()).toBe(start - 100);
});
