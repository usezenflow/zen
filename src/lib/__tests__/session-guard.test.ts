import { describe, expect, it } from "vitest";
import { sessionIsDead } from "../session-guard";

// Signs out only on a refused session (401, 403) while the server is healthy.
describe("sessionIsDead", () => {
	it.each([
		[401, true, true],
		[403, true, true],
		[401, false, false], // server unwell
		[500, true, false], // another error
		[undefined, true, false], // no response
	])("status %s, server healthy %s -> dead %s", (status, healthy, want) => {
		expect(sessionIsDead(status, healthy)).toBe(want);
	});
});
