// The repeat's taps at the cap: a line says why no more sessions can be added.
import { render, screen } from "@testing-library/react-native";
import { RepeatEditor } from "@/components/home/repeat-editor";
import { plusDays } from "@/lib/home/edit";
import { t } from "@/lib/i18n";
import { MAX_SERIES_ROWS } from "@/shared";

jest.mock("expo-haptics", () => ({ selectionAsync: () => Promise.resolve() }));

/** A daily repeat of `n` sessions from the 18th, with the taps as the sheet gives them. */
async function editor(n: number) {
	const days = Array.from({ length: n }, (_, i) => plusDays("2026-11-18", i));
	await render(
		<RepeatEditor days={days} from={days[0]} today="2026-11-17" time={540} minutes={60} busy={false} onDirty={() => {}} onChange={async () => {}} />,
	);
}

it("says why no more sessions can be added once the series is at the cap", async () => {
	await editor(MAX_SERIES_ROWS);
	expect(screen.getByText(t("A series has at most {n} sessions", { n: MAX_SERIES_ROWS }))).toBeTruthy();
});

it("says nothing while the series is under the cap", async () => {
	await editor(5);
	expect(screen.queryByText(/A series has at most/)).toBeNull();
});
