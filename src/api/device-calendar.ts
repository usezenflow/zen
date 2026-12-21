import type { SetCalendarTargetInput, SyncDeviceEventsInput, SyncDeviceEventsResponse, User } from "@/shared";
import { api } from "./base";

/** Turns the phone calendar on or off for this account. */
export async function setCalendarTarget(target: SetCalendarTargetInput["target"]): Promise<User> {
	const { data } = await api.patch("/users/update/calendar-target", { target } satisfies SetCalendarTargetInput);
	return data.data;
}

/** Mirrors non-Zenflow phone calendar events in `[from, to]`. */
export async function syncDeviceEvents(input: SyncDeviceEventsInput): Promise<SyncDeviceEventsResponse> {
	const { data } = await api.put("/sessions/device", input);
	return data.data;
}
