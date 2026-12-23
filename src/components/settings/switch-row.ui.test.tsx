import { fireEvent, render, screen } from "@testing-library/react-native";
import { View } from "react-native";
import { SwitchRow } from "@/components/settings/switch-row";

it("the switch is outside the row's button, and each acts alone", async () => {
	const onPress = jest.fn();
	const onChange = jest.fn();
	await render(<SwitchRow lead={<View />} title="LMS" onPress={onPress} checked={false} onCheckedChange={onChange} testID="row" switchTestID="toggle" />);
	for (let node = screen.getByTestId("toggle").parent; node; node = node.parent) expect(node.props.testID).not.toBe("row");
	await fireEvent.press(screen.getByTestId("toggle"));
	expect(onChange).toHaveBeenCalledWith(true);
	expect(onPress).not.toHaveBeenCalled();
	await fireEvent.press(screen.getByTestId("row"));
	expect(onPress).toHaveBeenCalledTimes(1);
});
