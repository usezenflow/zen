import { createMMKV } from "react-native-mmkv";
import { createDeviceCalendarStore } from "./device-calendar/store";
import type { KV } from "./session-disk";

const mmkv = createMMKV({ id: "zenflow.device-calendar" });

const kv: KV = {
	getString: (k) => mmkv.getString(k),
	set: (k, v) => mmkv.set(k, v),
	remove: (k) => {
		mmkv.remove(k);
	},
	getAllKeys: () => mmkv.getAllKeys(),
};

export const deviceCalendarStore = createDeviceCalendarStore(kv);
