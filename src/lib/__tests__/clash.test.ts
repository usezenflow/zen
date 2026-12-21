import { describe, expect, it } from "vitest";
import { clashOf, type NewItem } from "@/lib/home/clash";
import type { Row } from "@/lib/home/edit";

const NOW = 15 * 60 + 15;
const row = (over: Partial<Row>): Row => ({
	id: "u",
	title: "Urgent",
	date: "2030-01-01",
	start: NOW,
	end: NOW + 60,
	fixed: false,
	series: false,
	done: false,
	due: { date: "2030-01-01", at: 16 * 60 + 15 },
	...over,
});
const flexible: NewItem = { title: "New", len: 60, due: 16 * 60 + 30 };
const dnd: NewItem = { title: "Busy", len: 60, at: [15 * 60 + 30, 16 * 60 + 30] };

describe("clashOf", () => {
	it("opens for a flexible task with no free slot and an urgent task", () => {
		const c = clashOf(flexible, 0, [row({})], NOW);
		expect(c?.tasks.map((x) => x.id)).toEqual(["u", "new"]);
		expect(c?.fixed).toBe(false);
	});
	it("stays shut when the preview found a slot", () => {
		expect(clashOf(flexible, 1, [row({})], NOW)).toBeNull();
	});
	it("stays shut with a lecture between now and the last deadline", () => {
		const lecture = row({ id: "l", fixed: true, start: 16 * 60, end: 17 * 60, due: null });
		expect(clashOf(flexible, 0, [row({}), lecture], NOW)).toBeNull();
	});
	it("ignores a task due over 3 hours away", () => {
		expect(clashOf(flexible, 0, [row({ due: { date: "2030-01-01", at: 19 * 60 } })], NOW)).toBeNull();
	});
	it("opens for a block over an urgent task", () => {
		const c = clashOf(dnd, 0, [row({})], NOW);
		expect(c?.fixed).toBe(true);
		expect(c?.out.short).toBeGreaterThan(0);
	});
	it("stays shut for a block over a task that is not urgent", () => {
		expect(clashOf(dnd, 0, [row({ due: { date: "2030-01-01", at: 19 * 60 } })], NOW)).toBeNull();
	});
});
