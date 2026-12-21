import type { Session } from "@/shared";
import { describe, expect, it } from "vitest";
import { detailOfDraft, detailOfSession, sessionEditHref } from "../session-detail";

describe("sessionEditHref", () => {
	it("builds the composer route for a plain id", () => {
		expect(sessionEditHref("abc")).toBe("/?open=abc");
	});
});

describe("detailOfDraft", () => {
	const item = { title: "Game", type: "LECTURE" as const, durationMinutes: 150, location: "B2.01", note: "<p>Bring laptop</p>" };

	it("takes the start, place and note from the draft", () => {
		const d = detailOfDraft(item, "2026-11-03T00:30:00.000Z", [
			{ kind: "fixed", label: "Tue 7:30 AM" },
			{ kind: "place", label: "B2.01" },
			{ kind: "repeat", label: "Weekly on Tue" },
		]);
		expect(d).toMatchObject({
			id: null,
			title: "Game",
			type: "LECTURE",
			start: "2026-11-03T00:30:00.000Z",
			durationMinutes: 150,
			location: "B2.01",
			note: "<p>Bring laptop</p>",
			prep: null,
			warnings: [],
			facts: [],
		});
	});

	it("carries the prep target and leaves its link chip out of the facts", () => {
		const d = detailOfDraft({ ...item, type: "TASK", prep: { title: "Algorithms", type: "EXAM" } }, null, [
			{ kind: "link", label: "For Algorithms, Exam, Fri 6/11" },
		]);
		expect(d.prep).toEqual({ title: "Algorithms", type: "EXAM" });
		expect(d.facts).toEqual([]);
	});

	it("splits the rest of the chips into warnings and facts, with the caption as a fact", () => {
		const d = detailOfDraft(
			item,
			null,
			[
				{ kind: "warn", label: "Late" },
				{ kind: "day", label: "Due Fri 6/11" },
				{ kind: "length", label: "2h 30m" },
			],
			"Next Wed 4/11",
		);
		expect(d.warnings).toEqual(["Late"]);
		expect(d.facts).toEqual(["Due Fri 6/11", "Next Wed 4/11"]);
		expect(d.start).toBeNull();
	});
});

describe("detailOfSession", () => {
	const session = {
		id: "s1",
		title: "Algorithms",
		type: "TASK",
		durationMinutes: 90,
		scheduledStartTime: "2026-10-15T03:00:00.000Z",
		location: null,
		note: "<ul><li>Chapter 4</li></ul>",
	} as unknown as Session;

	it("reads the saved session, the note as HTML", () => {
		expect(detailOfSession(session)).toMatchObject({
			id: "s1",
			title: "Algorithms",
			start: "2026-10-15T03:00:00.000Z",
			durationMinutes: 90,
			location: null,
			note: "<ul><li>Chapter 4</li></ul>",
			prep: null,
			facts: [],
		});
	});

	it("is a null note when the saved note is empty", () => {
		expect(detailOfSession({ ...session, note: " " } as Session).note).toBeNull();
	});
});
