import { requireNativeModule } from "expo";
import { expoCalendarAdapter } from "@/lib/device-calendar/expo-adapter";

// expo-calendar's own JS over a fake native module: how it reports a missing row is what the adapter depends on.
jest.mock("expo", () => {
	const native = {
		getEventById: jest.fn(),
		getCalendarById: jest.fn(),
		ExpoCalendar: class {},
		ExpoCalendarEvent: class {},
		ExpoCalendarAttendee: class {},
		ExpoCalendarReminder: class {},
	};
	return { ...jest.requireActual("expo"), isRunningInExpoGo: () => false, requireNativeModule: () => native };
});
const mockNative = requireNativeModule<{ getEventById: jest.Mock; getCalendarById: jest.Mock }>("CalendarNext");

const failure = (message: string, code: string) => Object.assign(new Error(message), { code });

it("reads a deleted event as gone on iOS, which rejects with a code", async () => {
	mockNative.getEventById.mockRejectedValue(failure("Event with id e1 could not be found", "ERR_EVENT_NOT_FOUND"));
	expect(await expoCalendarAdapter.readEvent("e1")).toBeNull();
});

it("reads a deleted event as gone on Android, which answers null", async () => {
	mockNative.getEventById.mockResolvedValue(null);
	expect(await expoCalendarAdapter.readEvent("e1")).toBeNull();
});

it("does not take a failed read for a deleted event", async () => {
	mockNative.getEventById.mockRejectedValue(failure("Permissions module not found", "ERR_PERMISSIONS_MANAGER_NOT_FOUND"));
	expect(await expoCalendarAdapter.readEvent("e1")).toBeUndefined();
	mockNative.getEventById.mockResolvedValue({ startDate: "2026-11-02T02:00:00.000Z", endDate: "2026-11-02T03:00:00.000Z", alarms: [null] });
	expect(await expoCalendarAdapter.readEvent("e1")).toBeUndefined();
});

it("rejects the events of a deleted calendar instead of listing none", async () => {
	mockNative.getCalendarById.mockResolvedValue(null);
	await expect(expoCalendarAdapter.listEvents("c1", new Date(), new Date())).rejects.toThrow();
});
