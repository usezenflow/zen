import { describe, expect, it } from "vitest";
import { foldText, pushRecent, searchKind } from "../search";

describe("search", () => {
	it("folds Vietnamese accents and đ", () => {
		expect(foldText("Ôn Đọc")).toBe("on doc");
	});

	it("keeps recent queries newest first, accent and case blind, capped", () => {
		expect(pushRecent(["thi", "ôn"], " On ")).toEqual(["On", "thi"]);
		expect(pushRecent(["a", "b", "c", "d", "e"], "f")).toEqual(["f", "a", "b", "c", "d"]);
		expect(pushRecent(["a"], "  ")).toEqual(["a"]);
	});

	it("kinds a result by its prep link, then its type", () => {
		expect(searchKind({ type: "TASK", prepForSessionId: "e1" })).toBe("study");
		expect(searchKind({ type: "LECTURE", prepForSessionId: null })).toBe("lec");
		expect(searchKind({ type: "DND", prepForSessionId: null })).toBe("dnd");
	});
});
