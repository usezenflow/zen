import { create } from "zustand";
import { updateBasicInfo } from "@/api/users";
import { isOffline } from "@/hooks/use-offline";
import { useUserStore } from "@/hooks/use-user-store";
import { debugLog } from "@/lib/debug-log";
import { queuePendingPrefs } from "@/lib/pending-prefs";
import { isQueueableFailure } from "@/lib/preferences-sync";
import { dropPushRegistration, readPermission, registerThisDevice, requestPermission } from "@/lib/push";
import { decidePushAction, type PushPermission } from "@/lib/push-sync";
import { createSerialGate } from "@/lib/serial-gate";
import { withTimeout } from "@/lib/with-timeout";

type State = {
	/** OS notification permission; `null` until first read. */
	permission: PushPermission | null;
};

type Action = {
	/** Re-read OS permission (never prompts). */
	refresh: () => Promise<void>;
	/** Login / launch / foreground rule (see `decidePushAction`). */
	sync: () => Promise<void>;
	/**
	 * Explicit enable, step 1: prompt and PATCH the preference. True once that is
	 * saved. Step 2, registering this device, runs in the background and is
	 * retried by `sync` on failure.
	 */
	enable: () => Promise<boolean>;
	/** Explicit disable: PATCH false and unregister this device. */
	disable: () => Promise<void>;
	/** Logout: unregister this device only; the preference is kept. */
	unregisterOnLogout: () => Promise<void>;
};

/**
 * `enable()` in flight. Taps queued behind a busy JS thread would otherwise run
 * `enable()` several times at once (several `requestPermissionsAsync` calls),
 * and `sync()` must not race an explicit enable's PATCH.
 */
let enabling: Promise<boolean> | null = null;

/** User id we already showed the system prompt for in this login/session. */
let promptedFor: string | null = null;

/**
 * Register/unregister run through one gate: strictly in call order, and any
 * unregister invalidates registrations still waiting, so a late login/foreground
 * registration can't re-add the token after the user turned notifications off.
 */
const pushGate = createSerialGate();

const register = (stillWanted: () => boolean = () => true) =>
	pushGate.run((isCurrent) => (stillWanted() ? registerThisDevice(isCurrent) : Promise.resolve(false)), false);

const unregister = () => {
	pushGate.invalidate();
	return pushGate.run(() => dropPushRegistration(), undefined);
};

/** PATCH the server preference and mirror the response into the user store. */
async function saveAllow(allowNotifications: boolean): Promise<boolean> {
	try {
		useUserStore.getState().updateUser(await updateBasicInfo({ allowNotifications }));
		return true;
	} catch (error) {
		if (!isQueueableFailure(error)) return false;
		// Offline: keep the choice and send it once reconnected (`flushPendingPrefs`).
		await queuePendingPrefs({ allowNotifications });
		const user = useUserStore.getState().user;
		if (user) useUserStore.getState().updateUser({ ...user, allowNotifications });
		return true;
	}
}

/**
 * Single source for "Allow notifications": the server column
 * (`user.allowNotifications`, in the user store) plus OS permission (here).
 * Settings, the onboarding step and the "Finish setting up" card all go
 * through this store.
 */
export const usePushStatusStore = create<State & Action>((set) => ({
	permission: null,
	refresh: async () => {
		set({ permission: await readPermission() });
	},
	sync: async () => {
		const user = useUserStore.getState().user;
		if (!user) return;
		if (enabling) return;
		let permission = await readPermission();
		set({ permission });
		let action = decidePushAction({
			allowNotifications: user.allowNotifications,
			permission,
			alreadyPrompted: promptedFor === user.id,
		});
		if (enabling) return;
		if (action === "prompt") {
			promptedFor = user.id;
			permission = await requestPermission();
			set({ permission });
			action = permission === "granted" ? "register" : "disable";
		}
		if (action === "register") {
			// The preference may have been switched off while we awaited the OS.
			await register(() => useUserStore.getState().user?.allowNotifications === true);
		} else if (action === "disable") await saveAllow(false);
	},
	enable: () => {
		enabling ??= (async () => {
			const t0 = Date.now();
			debugLog("push", "enable: start");
			try {
				const user = useUserStore.getState().user;
				if (user) promptedFor = user.id; // an explicit ask counts as this login's prompt
				let permission = await withTimeout(readPermission(), 5_000).catch(() => null);
				debugLog("push", `enable: read=${permission} +${Date.now() - t0}ms`);
				if (permission !== "granted") permission = await requestPermission();
				debugLog("push", `enable: ask=${permission} +${Date.now() - t0}ms`);
				set({ permission });
				if (permission !== "granted") {
					// A timeout (null) is not a refusal; keep the saved preference.
					if (permission !== null) await saveAllow(false);
					return false;
				}
				// A hung save must not leave `enabling` set; a timeout reads as not saved.
				if (!(await withTimeout(saveAllow(true), 15_000).catch(() => false))) return false;
				debugLog("push", `enable: saved +${Date.now() - t0}ms`);
				// Step 2 runs behind the toggle: a stalled keychain or token fetch must not
				// hold the UI. A failure keeps allowNotifications true; the next launch or
				// foreground `sync` retries the registration.
				if (!isOffline()) void register().catch(() => {});
				return true;
			} finally {
				enabling = null;
			}
		})();
		return enabling;
	},
	disable: async () => {
		await saveAllow(false);
		// Offline the server still holds this device; once `allowNotifications:false`
		// syncs it sends nothing.
		if (!isOffline()) await unregister();
	},
	unregisterOnLogout: async () => {
		await unregister();
	},
}));

// Per-login: new prompt allowance + fresh permission read when the user changes.
useUserStore.subscribe((state, prev) => {
	if (state.user?.id !== prev.user?.id) {
		promptedFor = null;
		usePushStatusStore.setState({ permission: null });
	}
});
