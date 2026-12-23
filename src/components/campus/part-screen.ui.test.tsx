import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import FeesScreen from "@/app/(app)/fees";
import MarksScreen from "@/app/(app)/marks";
import { t } from "@/lib/i18n";
import { saveCreds } from "@/zen/lib/dlu/creds";
import { _reset as resetQueue } from "@/zen/lib/queue";
import { kvSet } from "@/zen/lib/store";
import { vnd } from "@/zen/lib/sync";
import { feeRows, OWED, STUDENT } from "../../../test/msw/fixtures";
import { portalSlow } from "../../../test/msw/scenarios";
import { calls, server } from "../../../test/msw/server";

jest.mock("expo-router", () => {
	const { useEffect } = require("react");
	return { useFocusEffect: (fn: () => void) => useEffect(fn, [fn]), useRouter: () => ({ canGoBack: () => true, back: jest.fn(), push: jest.fn(), replace: jest.fn() }) };
});
// MMKV is native-only.
jest.mock("react-native-mmkv", () => ({ createMMKV: () => ({ getString: () => undefined, set: () => {}, remove: () => {}, getAllKeys: () => [], clearAll: () => {} }) }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockPortal = { connected: true };
jest.mock("@/api/integrations", () => ({ listIntegrations: async () => [{ provider: "PORTAL", failing: false, ...mockPortal }] }));
jest.mock("@/components/offline-indicator", () => ({ OfflineIndicator: () => null }));

const W = { timeout: 10_000 };
beforeEach(async () => {
	resetQueue();
	mockPortal.connected = true;
	await saveCreds({ studentId: STUDENT, password: "p", portalApiKey: "key" });
});

it("marks: nothing saved offers a sync, which lands the GPA and the courses", async () => {
	await render(<MarksScreen />);
	await waitFor(() => expect(screen.getByText(t("No marks yet"))).toBeTruthy(), W);
	await fireEvent.press(screen.getByTestId("marks.state.action"));
	await waitFor(() => expect(screen.getByText("3,60")).toBeTruthy(), W);
	expect(calls).toContain("GET /api/student/marks");
	expect(screen.getByText("Toán rời rạc")).toBeTruthy();
});

it("marks: without a portal login the empty state says to connect", async () => {
	mockPortal.connected = false;
	await render(<MarksScreen />);
	await waitFor(() => expect(screen.getByText(t("Connect Online to see your marks"))).toBeTruthy(), W);
});

it("marks: a slow portal says when it tries again", async () => {
	server.use(...portalSlow);
	await render(<MarksScreen />);
	await fireEvent.press(await screen.findByText(t("Sync now")));
	await waitFor(() => expect(screen.getByText(/^Sẽ thử lại lúc \d/)).toBeTruthy(), W);
});

it("fees: shows what is left across terms and offers to pay", async () => {
	await kvSet("fees.rows", JSON.stringify(feeRows));
	await render(<FeesScreen />);
	await waitFor(() => expect(screen.getAllByText(vnd(OWED)).length).toBeGreaterThan(0), W);
	expect(screen.getByText(t("Pay fees"))).toBeTruthy();
	expect(screen.getByText("Đã đóng 01/03")).toBeTruthy();
});

it("fees: all paid shows no pay button", async () => {
	await kvSet("fees.rows", JSON.stringify(feeRows.slice(1)));
	await render(<FeesScreen />);
	await waitFor(() => expect(screen.getByText(t("All paid"))).toBeTruthy(), W);
	expect(screen.queryByText(t("Pay fees"))).toBeNull();
});
