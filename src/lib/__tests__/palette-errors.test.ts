import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { reportError } from "../palette/errors";

const badRequest = (message: string | string[]) => ({
	isAxiosError: true,
	message: "Request failed with status code 400",
	response: { status: 400, data: { message } },
});

describe("reportError on 400 validation errors", () => {
	afterEach(() => setLanguage("vi"));

	it("translates known backend 400 messages from i18n-vi", () => {
		setLanguage("vi");
		expect(reportError("add", badRequest("Sessions cannot repeat or have a start"))).toBe("Việc chia buổi không lặp lại được");
		expect(reportError("add", badRequest("Sessions are longer than the task"))).toBe("Tổng các buổi dài hơn cả việc");
	});

	it("translates class-validator array-size and rrule errors into Vietnamese", () => {
		setLanguage("vi");
		expect(reportError("add", badRequest(["sittings must contain no more than 48 elements"]))).toBe("Tối đa 48 buổi giữ sẵn.");
		expect(reportError("add", badRequest(["rrule must repeat daily, weekly or monthly"]))).toBe("Chỉ lặp hằng ngày, tuần hoặc tháng.");
	});

	it("preserves unknown 400 messages instead of replacing them with a generic toast", () => {
		setLanguage("vi");
		expect(reportError("add", badRequest("Custom validation detail"))).toBe("Custom validation detail");
		setLanguage("en");
		expect(reportError("add", badRequest("Sessions cannot repeat or have a start"))).toBe("Sessions cannot repeat or have a start");
	});

	it("falls back to the generic hint only when the server message is blank", () => {
		setLanguage("vi");
		expect(reportError("add", badRequest("   "))).toBe("Kiểm tra lại thông tin rồi thử lại");
	});
});
