import { AxiosError } from "axios";
import { describe, expect, it } from "vitest";
import { isQueueableFailure, mergePending, parsePending, patchToUpdateInput, pendingFromInput } from "../preferences-sync";

const DEVICE = "Asia/Tokyo";

describe("patchToUpdateInput", () => {
	it("maps UI names to API names", () => {
		expect(patchToUpdateInput({ language: "en" }, DEVICE)).toEqual({ lang: "en" });
	});
	it("passes explicit zones through", () => {
		expect(patchToUpdateInput({ timezone: "UTC" }, DEVICE)).toEqual({ timezone: "UTC" });
	});
});

describe("offline queue", () => {
	it("later edits win per field and unknown fields are dropped", () => {
		expect(mergePending({ lang: "en", timezone: "UTC" }, { lang: "vi" })).toEqual({
			lang: "vi",
			timezone: "UTC",
		});
		expect(parsePending(JSON.stringify({ lang: "en", foo: "x" }))).toEqual({
			lang: "en",
		});
		expect(parsePending("not json")).toEqual({});
		expect(parsePending(null)).toEqual({});
	});

	it("queues only when the server was never reached", () => {
		expect(isQueueableFailure(new AxiosError("Offline", "ERR_OFFLINE"))).toBe(true);
		const rejected = new AxiosError("bad", "ERR_BAD_REQUEST", undefined, undefined, {
			status: 400,
		} as never);
		expect(isQueueableFailure(rejected)).toBe(false);
		expect(isQueueableFailure(new Error("x"))).toBe(false);
	});

	it("pulls the queueable fields out of a PATCH body", () => {
		expect(
			pendingFromInput({
				lang: "en",
				onboarded: true,
				allowNotifications: false,
			}),
		).toEqual({ lang: "en", allowNotifications: false });
	});
});
