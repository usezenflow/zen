// A listed row's check, with Delete on it for a screen reader: the row has no button of its own to delete with.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Check } from "@/components/ui/panel";
import { t } from "@/lib/i18n";

it("a check offers Delete as an accessibility action, and runs it", async () => {
	const onDelete = jest.fn();
	await render(<Check on={false} label="Essay" onPress={() => {}} onDelete={onDelete} />);
	const check = screen.getByRole("checkbox", { name: "Essay" });
	expect(check.props.accessibilityActions).toEqual([{ name: "delete", label: t("Delete") }]);
	fireEvent(check, "accessibilityAction", { nativeEvent: { actionName: "delete" } });
	expect(onDelete).toHaveBeenCalledTimes(1);
});

it("a check without onDelete offers no delete action", async () => {
	await render(<Check on={false} label="Essay" onPress={() => {}} />);
	expect(screen.getByRole("checkbox", { name: "Essay" }).props.accessibilityActions).toBeUndefined();
});
