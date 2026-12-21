import { describe, expect, it } from "vitest";
import { decidePushAction, deriveNotificationsActive } from "../push-sync";

describe("deriveNotificationsActive", () => {
	it.each([
		[true, "granted", true],
		[false, "granted", false],
		[true, "denied", false],
		[true, "blocked", false],
		[true, null, false],
	])("server %s, OS %s -> %s", (server, os, want) => {
		expect(deriveNotificationsActive(server, os as "granted" | "denied" | "blocked" | null)).toBe(want);
	});
});

// Decision table. Opt-out and unread permission decide alone; the rest is one row each.
describe("decidePushAction", () => {
	const base = { allowNotifications: true, permission: "undetermined" as const, alreadyPrompted: false };
	it.each([
		["opted out, granted", { allowNotifications: false, permission: "granted" as const }, "none"],
		["permission not read yet", { permission: null }, "none"],
		["granted", { permission: "granted" as const }, "register"],
		["undetermined, not prompted", {}, "prompt"],
		["denied, not prompted", { permission: "denied" as const }, "prompt"],
		["undetermined, already prompted in this login", { alreadyPrompted: true }, "disable"],
		["blocked", { permission: "blocked" as const }, "disable"],
	])("%s -> %s", (_, over, want) => {
		expect(decidePushAction({ ...base, ...over })).toBe(want);
	});
});
