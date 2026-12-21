import { describe, expect, it } from "vitest";
import { noteBlocks, noteText } from "@/lib/home/edit-note";

describe("noteBlocks", () => {
	it("keeps paragraphs, bold runs and decoded entities", () => {
		expect(noteBlocks("<p>Bring <b>laptop</b> &amp; charger</p><p>Room 2</p>")).toEqual([
			{
				kind: "p",
				runs: [
					{ text: "Bring ", bold: false },
					{ text: "laptop", bold: true },
					{ text: " & charger", bold: false },
				],
			},
			{ kind: "p", runs: [{ text: "Room 2", bold: false }] },
		]);
	});

	it("reads an ordered list after a bold title, one item per li", () => {
		const blocks = noteBlocks("<p><b>Topics</b></p>\n<ol><li>Stacks</li><li>Queues</li></ol>");
		expect(blocks[1]).toEqual({
			kind: "list",
			ordered: true,
			items: [[{ text: "Stacks", bold: false }], [{ text: "Queues", bold: false }]],
		});
		expect(blocks).toHaveLength(2);
	});
});

describe("noteText", () => {
	it("a list note flattens to bullet lines", () => {
		expect(noteText("<p>Topics</p><ul><li>Stacks</li></ul><ol><li>One</li><li>Two</li></ol>")).toBe("Topics\n• Stacks\n1. One\n2. Two");
	});
});
