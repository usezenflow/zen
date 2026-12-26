// The item sheet's place row while the student types a link: the phone's own URL class, as expo ships it.
import { render, screen } from "@testing-library/react-native";
import { EditInfo } from "@/components/home/edit-info";

// The URL class the phone runs, as expo resolves it, not jest's own.
const resolveFrom = (require as unknown as { resolve: (id: string, o?: { paths: string[] }) => string }).resolve.bind(require);
globalThis.URL = require(resolveFrom("whatwg-url-minimum", { paths: [resolveFrom("expo/package.json")] })).URL;

jest.mock("expo-router", () => ({ useRouter: () => ({ replace: jest.fn(), back: jest.fn() }) }));
jest.mock("expo-sqlite", () => ({
	openDatabaseAsync: async () => ({ execAsync: async () => {}, getAllAsync: async () => [], runAsync: async () => {}, withTransactionAsync: async (f: () => Promise<void>) => f() }),
}));
jest.mock("@/zen/lib/widgets", () => ({ pushWidgets: () => {} }));
jest.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: jest.fn() }) }));

const info = { place: null, note: null, due: null, prep: null, repeat: null };

/** The place row in edit mode, showing `location` as the student has it. */
async function placeRow(location: string) {
	await render(<EditInfo info={info} fresh={{}} kind="task" edit={{ values: { location, note: "" }, set: jest.fn(), ask: () => true }} />);
}

it("shows a place that is only 'https://' as typed, without throwing", async () => {
	await placeRow("https://");
	expect(screen.getByText("https://")).toBeTruthy();
});

it("shows the host of a whole link", async () => {
	await placeRow("https://lms.example.edu/room/12");
	expect(screen.getByText("lms.example.edu")).toBeTruthy();
});

it("names the event under the deadline of a task that prepares for it", async () => {
	await render(<EditInfo info={{ ...info, due: "Due T4 18/11, 14:00", prep: { title: "Họp nhóm", kind: "dnd", done: 0, total: 1 } }} fresh={{}} kind="study" />);
	expect(screen.getByTestId("edit.info.due")).toHaveTextContent("Due T4 18/11, 14:00Họp nhóm");
	expect(screen.queryByTestId("edit.info.prep")).toBeNull();
});
