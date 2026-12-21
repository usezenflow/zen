import type { CreateSessionInput } from "@/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { buildItems, defaultDeadline, type Line } from "../palette/items";
import type { PrepLink } from "../palette/subjects";

// Tue 27/10
const now = new Date(2026, 9, 27, 10, 0);
const examAt = new Date(2026, 10, 3, 9, 0);
const exam: PrepLink = { sessionId: "exam-1", startsAt: examAt, kind: "EXAM", subject: "Toán cao cấp" };

type Payload = CreateSessionInput & { deadline: string; prepForSessionId?: string };
const task = (o: Partial<Line> = {}): Line => ({ title: "Ôn tập", ...o });
const first = (line: Line) => buildItems([line], now)!.items[0] as Payload;

beforeEach(() => setLanguage("en"));

describe("buildItems with a prep link", () => {
	it("is due at the exam when no deadline is typed", () => {
		expect(first(task({ prepFor: exam })).deadline).toBe(examAt.toISOString());
	});
	it("keeps a typed deadline over the exam", () => {
		const deadline = new Date(2026, 10, 2, 18);
		expect(first(task({ prepFor: exam, deadline })).deadline).toBe(deadline.toISOString());
	});
	it("uses the 7 day default without a link", () => {
		expect(Date.parse(first(task()).deadline)).toBe(defaultDeadline(now).getTime());
	});
	it("sends the session id of the link", () => {
		expect(first(task({ prepFor: exam })).prepForSessionId).toBe("exam-1");
	});
	it.each([
		["started one minute ago", new Date(2026, 9, 27, 9, 59), true],
		["starts in one minute", new Date(2026, 9, 27, 10, 1), false],
	])("a link to a session that %s is dropped: %s", (_, startsAt, dropped) => {
		const built = buildItems([task({ prepFor: { ...exam, startsAt } })], now)!;
		const item = built.items[0] as Payload;
		expect(item.prepForSessionId === undefined).toBe(dropped);
		expect(built.sources[0].prepDropped === true).toBe(dropped);
		if (dropped) expect(Date.parse(item.deadline)).toBe(defaultDeadline(now).getTime());
	});
	it("links a split task", () => {
		const item = first(task({ prepFor: exam, minutes: 360, parts: 2 }));
		expect(item).toMatchObject({ prepForSessionId: "exam-1", parts: 2, durationMinutes: 360 });
	});
});

describe("buildItems for an assignment with no start", () => {
	const assignment = (o: Partial<Line> = {}): Line => task({ type: "ASSIGNMENT", ...o });

	it("sends the deadline without a start, and the batch keeps its one item", () => {
		const built = buildItems([assignment({ deadline: new Date(2026, 10, 3, 18) })], now)!;
		expect(built.items).toHaveLength(1);
		expect(built.items[0]).toMatchObject({
			type: "ASSIGNMENT",
			deadline: new Date(2026, 10, 3, 18).toISOString(),
		});
		expect(built.items[0]).not.toHaveProperty("scheduledStartTime");
		expect(built.items[0]).not.toHaveProperty("notBefore");
	});
	it("takes the task path: prep link, parts and planKey", () => {
		const item = buildItems([assignment({ prepFor: exam, minutes: 360, parts: 2, planKey: "k" })], now)!.items[0];
		expect(item).toMatchObject({
			type: "ASSIGNMENT",
			deadline: examAt.toISOString(),
			durationMinutes: 360,
			parts: 2,
			planKey: "k",
			prepForSessionId: "exam-1",
		});
	});
	it("keeps the start branch when a start is given", () => {
		const start = new Date(2026, 10, 3, 9);
		const item = buildItems([assignment({ start })], now)!.items[0];
		expect(item).toMatchObject({ type: "ASSIGNMENT", scheduledStartTime: start.toISOString() });
		expect(item).toHaveProperty("deadline");
	});
});
