import { createDeviceCalendarStore } from "./device-calendar/store";
import type { KV } from "./session-disk";

/** Web has no phone calendar; the same interface over nothing. */
const empty: KV = {
	getString: () => undefined,
	set: () => {},
	remove: () => {},
	getAllKeys: () => [],
};

export const deviceCalendarStore = createDeviceCalendarStore(empty);
