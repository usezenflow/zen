import type { Session, SessionType } from "@/shared";
import { describe, expect, it } from "vitest";
import { linkFor, matchScore, nextOf, prepLinkOf, type Subject, subjectsOf } from "../palette/subjects";

const now = new Date("2026-10-27T10:00:00+07:00");
const at = (iso: string) => new Date(iso).toISOString();

const sess = (o: Partial<Session> & { id: string; type: SessionType }) => ({ title: "t", courseKey: null, scheduledStartTime: null, ...o }) as Session;

const algebra = [
	sess({ id: "lec-1028", type: "LECTURE", title: "Toán cao cấp", courseKey: "portal:alg", scheduledStartTime: at("2026-10-28T02:00:00Z") }),
	sess({ id: "lec-1021", type: "LECTURE", title: "Toán cao cấp", courseKey: "portal:alg", scheduledStartTime: at("2026-10-21T02:00:00Z") }),
	sess({ id: "exam", type: "EXAM", title: "Toán cao cấp thi", courseKey: "portal:alg", scheduledStartTime: at("2026-11-20T01:00:00Z") }),
];
const subjects = subjectsOf(algebra, now);
const alg = () => subjects.find((s) => s.key === "portal:alg") as Subject;

describe("subjectsOf", () => {
	it.each([
		["a DND block", sess({ id: "d", type: "DND", scheduledStartTime: at("2026-10-28T02:00:00Z") })],
		["a lecture that has started", sess({ id: "x", type: "LECTURE", title: "Cũ", scheduledStartTime: at("2026-10-01T02:00:00Z") })],
		[
			"a portal assignment with a deadline",
			sess({
				id: "a",
				type: "ASSIGNMENT",
				source: "PORTAL",
				deadline: at("2026-11-05T10:00:00Z"),
				courseKey: "k",
				scheduledStartTime: at("2026-11-01T02:00:00Z"),
			}),
		],
		[
			"an LMS assignment without a deadline",
			sess({ id: "b", type: "ASSIGNMENT", source: "LMS", deadline: null, courseKey: "k", scheduledStartTime: at("2026-11-01T02:00:00Z") }),
		],
	])("leaves out %s", (_, s) => {
		expect(subjectsOf([s], now)).toEqual([]);
	});
	it("groups prep sessions by courseKey, named by the lecture", () => {
		expect(subjects.map((s) => s.name)).toEqual(["Toán cao cấp"]);
		expect(alg().sessions).toHaveLength(3);
	});
});

describe("nextOf", () => {
	it("picks the next lecture or exam", () => {
		expect(nextOf(alg(), now)?.id).toBe("lec-1028");
	});
	it.each([
		["started one minute ago", "2026-10-27T09:59:00+07:00", "next"],
		["starting exactly now", "2026-10-27T10:00:00+07:00", "next"],
		["starting one minute from now", "2026-10-27T10:01:00+07:00", "cand"],
	])("with a session %s, the next is %s", (_, iso, want) => {
		const s = subjectsOf(
			[
				sess({ id: "cand", type: "LECTURE", title: "E", courseKey: "k", scheduledStartTime: new Date(iso).toISOString() }),
				sess({ id: "next", type: "LECTURE", title: "E", courseKey: "k", scheduledStartTime: at("2026-10-28T02:00:00Z") }),
			],
			now,
		)[0];
		expect(nextOf(s, now)?.id).toBe(want);
	});
	it("breaks a tie on start by id", () => {
		const tie = subjectsOf(
			[
				sess({ id: "b", type: "EXAM", title: "E", courseKey: "k", scheduledStartTime: at("2026-11-01T02:00:00Z") }),
				sess({ id: "a", type: "EXAM", title: "E", courseKey: "k", scheduledStartTime: at("2026-11-01T02:00:00Z") }),
			],
			now,
		)[0];
		expect(nextOf(tie, now)?.id).toBe("a");
	});
});

describe("matchScore", () => {
	it.each([
		["toan cao cap", 4],
		["toan", 3],
		["cao", 2],
		["toam", 1],
		["lich su", 0],
	])("scores %s as %i", (query, score) => {
		expect(matchScore(query, "Toán cao cấp")).toBe(score);
	});
	it("is accent-insensitive in both directions", () => {
		expect(matchScore("vat ly", "Vật lý đại cương")).toBe(3);
		expect(matchScore("Vật Lý", "vat ly dai cuong")).toBe(3);
	});
});

describe("linkFor and prepLinkOf", () => {
	it("links the best matching subject to its next session", () => {
		expect(linkFor("toan", subjects, now)).toMatchObject({ subject: "Toán cao cấp", sessionId: "lec-1028", kind: "LECTURE" });
	});
	it.each([
		["an unknown subject", "lich su", subjects],
		["a subject with nothing left", "toan", []],
	])("is null for %s", (_, query, list) => {
		expect(linkFor(query, list, now)).toBeNull();
	});
	it("links a session by its id with its start", () => {
		const link = prepLinkOf(alg(), algebra[2]);
		expect(link).toMatchObject({ sessionId: "exam", kind: "EXAM" });
		expect(link.startsAt.toISOString()).toBe("2026-11-20T01:00:00.000Z");
	});
});
