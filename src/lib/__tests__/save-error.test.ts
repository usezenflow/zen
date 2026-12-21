import { describe, expect, it } from "vitest";
import {
	describeSaveError,
	extractServerMessage,
	NETWORK_ERROR_MESSAGE,
	OFFLINE_ERROR_CODE,
	OFFLINE_ERROR_MESSAGE,
	SERVER_ERROR_MESSAGE,
	TIMEOUT_ERROR_MESSAGE,
	TOO_LARGE_ERROR_MESSAGE,
} from "../save-error";

const axiosErr = (over: Record<string, unknown>) => ({ isAxiosError: true, message: "", ...over });

describe("extractServerMessage", () => {
	it.each([
		["a string, trimmed", { message: " hi " }, "hi"],
		["a list, one line each", { message: ["a", "b"] }, "a\nb"],
		["an empty message", { message: "" }, undefined],
		["an HTML body", "<html>", undefined],
	])("reads %s", (_, body, want) => {
		expect(extractServerMessage(body)).toBe(want);
	});
});

// Decision table over the error shape.
describe("describeSaveError", () => {
	it.each([
		["an offline refusal", axiosErr({ code: OFFLINE_ERROR_CODE }), OFFLINE_ERROR_MESSAGE],
		["a network error without a response", axiosErr({ code: "ERR_NETWORK", message: "Network Error" }), NETWORK_ERROR_MESSAGE],
		["a timeout without a response", axiosErr({ code: "ECONNABORTED", message: "timeout of 8000ms exceeded" }), TIMEOUT_ERROR_MESSAGE],
		["413 with a message", axiosErr({ response: { status: 413, data: { message: "too large" } } }), TOO_LARGE_ERROR_MESSAGE],
		["500 with a message", axiosErr({ response: { status: 500, data: { message: "Internal" } } }), SERVER_ERROR_MESSAGE],
		["502 with an HTML body", axiosErr({ response: { status: 502, data: "<html>" } }), SERVER_ERROR_MESSAGE],
		["400 with a message", axiosErr({ response: { status: 400, data: { message: "Bad title" } } }), "Bad title"],
		["400 without a message", axiosErr({ response: { status: 400, data: "" } }), "fb"],
		["a non-axios error", new Error("boom"), "fb"],
		["no error", undefined, "fb"],
	])("%s -> the matching message", (_, err, want) => {
		expect(describeSaveError(err, "fb")).toBe(want);
	});
});
