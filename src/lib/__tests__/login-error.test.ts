import { describe, expect, it } from "vitest";
import { loginFailure } from "../login-error";

describe("loginFailure", () => {
	it.each([
		[{ response: { status: 401 } }, "wrong"],
		[{ response: { status: 400 } }, "wrong"],
		[{ response: { status: 503 } }, "upstream"],
		[{ response: { status: 429 } }, "upstream"],
		[{}, "offline"],
	] as const)("maps %j", (error, kind) => expect(loginFailure(error)).toBe(kind));
});
