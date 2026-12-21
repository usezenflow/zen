import { describe, expect, it } from "vitest";
import { pendingSetupItems, routeForSession } from "../onboarding";

describe("routeForSession", () => {
	it("sends signed-out users to login", () => {
		expect(routeForSession(false, "(app)")).toBe("/(auth)/login");
		expect(routeForSession(false, "(auth)")).toBeNull();
	});
	it("leaves signed-in users out of the auth group", () => {
		expect(routeForSession(true, "(app)")).toBeNull();
		expect(routeForSession(true, "(auth)")).toBe("/(app)");
	});
});

describe("pendingSetupItems", () => {
	it("derives from real state", () => {
		expect(pendingSetupItems({ notificationsActive: true, dluConnected: true })).toEqual([]);
		expect(pendingSetupItems({ notificationsActive: false, dluConnected: false })).toEqual(["notifications", "dlu"]);
	});
});
