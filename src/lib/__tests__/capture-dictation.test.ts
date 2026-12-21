import { describe, expect, it } from "vitest";
import { releaseStops } from "../capture/dictation";

describe("releaseStops", () => {
	it("leaves a tap listening and stops on a hold", () => {
		expect(releaseStops(249)).toBe(false);
		expect(releaseStops(250)).toBe(true);
		expect(releaseStops(251)).toBe(true);
	});
});
