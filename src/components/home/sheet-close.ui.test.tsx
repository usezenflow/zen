// Sheets closed from code: the result lands at once, onClose once and only when the sheet is out.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { connectIntegration } from "@/api/integrations";
import { EditSheet } from "@/components/home/edit-sheet";
import { LmsSheet } from "@/components/home/lms-sheet";
import { offerUpdate, UpdatePrompt } from "@/components/update-prompt";
import { t } from "@/lib/i18n";
import type { Session } from "@/shared";

const mockSheet = { onClose: () => {}, dismiss: jest.fn(), mounts: 0 };
jest.mock("@/components/home/overlay-sheet", () => {
	const { useEffect, useImperativeHandle } = jest.requireActual("react");
	return {
		OverlaySheet: ({ ref, onClose, children }: { ref: never; onClose: () => void; children: unknown }) => {
			mockSheet.onClose = onClose;
			useImperativeHandle(ref, () => ({ dismiss: mockSheet.dismiss }));
			useEffect(() => void mockSheet.mounts++, []);
			return children;
		},
	};
});
jest.mock("@/api/integrations", () => ({ connectIntegration: jest.fn(), updateIntegration: jest.fn() }));
jest.mock("@/api/auth", () => ({ me: async () => null }));
jest.mock("@/hooks/use-user-store", () => ({ useUserStore: {} }));
jest.mock("@/lib/app-update", () => ({ checkUpdate: async () => null, installUpdate: jest.fn() }));
jest.mock("@/components/brand/koi", () => ({ KoiMark: () => null }));
const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ navigate: mockNavigate }) }));
jest.mock("@/hooks/use-field-save", () => ({ useFieldSave: (session: unknown) => ({ session, values: { title: "x" } }) }));
const mockEdit = { review: false, onClose: () => {}, onExams: () => {} };
jest.mock("@/hooks/use-edit-state", () => ({
	useEditState: ({ session, onClose }: { session: unknown; onClose: () => void }) => {
		mockEdit.onClose = onClose;
		return { session, review: mockEdit.review, kind: "task", hintCtx: {}, fresh: {}, text: "" };
	},
}));
jest.mock("@/components/home/edit-info", () => ({ EditInfo: ({ onExams }: { onExams: () => void }) => ((mockEdit.onExams = onExams), null) }));
jest.mock("@/components/home/edit-line", () => ({ EditLine: () => null }));
jest.mock("@/components/home/edit-review", () => ({ EditReview: () => null }));
jest.mock("@/components/home/inline-field", () => ({ InlineField: () => null }));

beforeEach(() => {
	jest.clearAllMocks();
	mockEdit.review = false;
});

const editSheet = (onClose: () => void) => (
	<EditSheet
		session={{ id: "a", title: "x", type: "TASK", scheduledStartTime: "2026-11-17T07:00:00.000Z", durationMinutes: 60 } as unknown as Session}
		sessions={[]}
		tz="Asia/Saigon"
		now={new Date("2026-11-17T03:00:00Z")}
		onPreview={() => {}}
		onMoved={() => {}}
		onClose={onClose}
	/>
);

it("connect: the account lands before the sheet is out; a refused login clears on typing", async () => {
	const onClose = jest.fn(), onConnected = jest.fn();
	await render(<LmsSheet studentId="" onClose={onClose} onConnected={onConnected} />);
	await fireEvent.changeText(screen.getByPlaceholderText(t("Student ID")), "1");
	await fireEvent.changeText(screen.getByPlaceholderText(t("LMS password")), "p");
	const submit = () => fireEvent(screen.getByPlaceholderText(t("LMS password")), "submitEditing");
	(connectIntegration as jest.Mock).mockRejectedValueOnce(Object.assign(new Error(), { isAxiosError: true, response: { status: 400 } }));
	await submit();
	expect(screen.getByText(t("Check your student ID and password."))).toBeTruthy();
	await fireEvent.changeText(screen.getByPlaceholderText(t("LMS password")), "q");
	expect(screen.queryByText(t("Check your student ID and password."))).toBeNull();

	(connectIntegration as jest.Mock).mockResolvedValue({ provider: "LMS", connected: true });
	await submit();
	await submit();
	expect(onConnected).toHaveBeenCalledTimes(1);
	expect(mockSheet.dismiss).toHaveBeenCalledTimes(1);
	expect(onClose).not.toHaveBeenCalled();
});

it("edit: closes through the sheet, once, and opens exams only after it", async () => {
	const onClose = jest.fn();
	await render(editSheet(onClose));
	await act(async () => mockEdit.onExams());
	expect(mockSheet.dismiss).toHaveBeenCalledTimes(1);
	expect(onClose).not.toHaveBeenCalled();
	expect(mockNavigate).not.toHaveBeenCalled();
	await act(async () => {
		mockSheet.onClose();
		mockSheet.onClose();
	});
	expect(onClose).toHaveBeenCalledTimes(1);
	expect(mockNavigate).toHaveBeenCalledTimes(1);
});

it("edit: a save from the review, with no sheet up, still closes", async () => {
	mockEdit.review = true;
	const onClose = jest.fn();
	await render(editSheet(onClose));
	await act(async () => mockEdit.onClose());
	expect(onClose).toHaveBeenCalledTimes(1);
});

it("update: one found while the sheet leaves gets a sheet of its own", async () => {
	await render(<UpdatePrompt />);
	const offer = (version: string) => act(async () => offerUpdate({ version, notes: [], url: "" } as never));
	await offer("2.0.0");
	const before = mockSheet.mounts;
	await fireEvent.press(screen.getByText(t("Not now")));
	expect(mockSheet.dismiss).toHaveBeenCalledTimes(1);
	await offer("2.1.0");
	expect(screen.getByText("2.0.0")).toBeTruthy();
	await act(async () => mockSheet.onClose());
	expect(screen.getByText("2.1.0")).toBeTruthy();
	expect(mockSheet.mounts).toBe(before + 1);
	await act(async () => mockSheet.onClose());
	expect(screen.queryByText("2.1.0")).toBeNull();
});
