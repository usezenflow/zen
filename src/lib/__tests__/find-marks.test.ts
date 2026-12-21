import { describe, expect, it } from "vitest";
import { hits, parse } from "@/lib/find";

const spans = (title: string, q: string) => hits(title, parse(q)).map(([a, b]) => title.slice(a, b));

describe("marks line up with the accented title", () => {
	it("marks the accented word for an unaccented query", () => {
		expect(spans("Giải tích 2", "giai")).toEqual(["Giải"]);
		expect(spans("Đọc sách", "doc")).toEqual(["Đọc"]);
	});
	it("keeps combining marks inside the range for a decomposed title", () => {
		const nfd = "Giải tích 2".normalize("NFD");
		expect(spans(nfd, "giai")).toEqual(["Giải".normalize("NFD")]);
		expect(spans("Cơ sở dữ liệu".normalize("NFD"), "lieu")).toEqual(["liệu".normalize("NFD")]);
	});
	it("keeps an accented word that folds to a stopword", () => {
		expect(spans("Ôn cơ sở dữ liệu", "ôn")).toEqual(["Ôn"]);
	});
	it("marks after an emoji", () => {
		expect(spans("📚 Giải tích", "tich")).toEqual(["tích"]);
	});
});
