import type { Session } from "@/shared";
import { describe, expect, it } from "vitest";
import { emptyState, medianMinutes, merge, record, seed } from "../palette/history";
import { createPaletteStore } from "../palette/store";
import type { KV } from "../session-disk";

describe("learned lengths", () => {
	it("keeps only the nine newest lengths of a title", () => {
		const s = emptyState();
		for (let i = 1; i <= 10; i++) record(s, { title: "a", durationMinutes: i * 15 }, i);
		expect(s.titles.a.minutes).toHaveLength(9);
		expect(s.titles.a.minutes[0]).toBe(30);
	});
	it.each([
		["no lengths", [], undefined],
		["one length of 15 minutes", [15], 15],
		["lengths of 12, 13, 14", [12, 13, 14], 15],
		["odd count, middle value", [70, 80, 90], 80],
		["even count, upper middle", [30, 60, 90, 120], 90],
	])("median of %s is %s", (_, lengths, want) => {
		const s = emptyState();
		for (const m of lengths) record(s, { title: "a", durationMinutes: m }, 1);
		expect(medianMinutes(s, "A")).toBe(want);
	});
	it("keys titles case-insensitively and trims them", () => {
		const s = emptyState();
		record(s, { title: " Toán ", durationMinutes: 60 }, 1);
		record(s, { title: "toán", durationMinutes: 60 }, 2);
		expect(Object.keys(s.titles)).toEqual(["toán"]);
		expect(s.titles["toán"]).toMatchObject({ count: 2, lastUsed: 2 });
	});
	it("never moves lastUsed back", () => {
		const s = emptyState();
		record(s, { title: "a", durationMinutes: 15 }, 9);
		record(s, { title: "a", durationMinutes: 15 }, 3);
		expect(s.titles.a.lastUsed).toBe(9);
	});
	it("learns from sessions, and none gives an empty state", () => {
		expect(seed([], 1)).toEqual(emptyState());
		const s = seed(
			[
				{ title: "Toán", durationMinutes: 60 },
				{ title: "Toán", durationMinutes: 90 },
			] as Session[],
			5,
		);
		expect(s.titles["toán"]).toMatchObject({ count: 2, lastUsed: 5 });
	});
});

describe("merge", () => {
	it("is a union that keeps the larger count and the newer lastUsed", () => {
		const a = emptyState();
		const b = emptyState();
		record(a, { title: "x", durationMinutes: 30 }, 1);
		record(a, { title: "x", durationMinutes: 30 }, 2);
		record(b, { title: "x", durationMinutes: 60 }, 9);
		record(b, { title: "q", durationMinutes: 15, location: "B" }, 1);
		const m = merge(a, b);
		expect(m.titles.x).toMatchObject({ count: 2, lastUsed: 9 });
		expect(Object.keys(m.titles).sort()).toEqual(["q", "x"]);
		expect(Object.keys(m.places)).toEqual(["B"]);
	});
	it("keeps the 500 most recently used titles", () => {
		const a = emptyState();
		for (let i = 0; i < 501; i++) record(a, { title: `t${i}`, durationMinutes: 15 }, i);
		const m = merge(a, emptyState());
		expect(Object.keys(m.titles)).toHaveLength(500);
		expect(m.titles.t500).toBeDefined();
		expect(m.titles.t0).toBeUndefined();
	});
});

describe("store", () => {
	const fake = (): KV & { data: Map<string, string> } => {
		const data = new Map<string, string>();
		return {
			data,
			getString: (k) => data.get(k),
			set: (k, v) => void data.set(k, v),
			remove: (k) => void data.delete(k),
			getAllKeys: () => [...data.keys()],
		};
	};
	it("saves and loads per user", () => {
		const store = createPaletteStore(fake());
		const s = emptyState();
		record(s, { title: "a", durationMinutes: 15 }, 1);
		store.save("u1", s);
		expect(store.load("u1")).toEqual(s);
		expect(store.load("u2")).toEqual(emptyState());
	});
	it("reads corrupt storage as empty", () => {
		const kv = fake();
		kv.set("zf.palette.u1", "{not json");
		expect(createPaletteStore(kv).load("u1")).toEqual(emptyState());
	});
	it("clear removes only palette keys", () => {
		const kv = fake();
		kv.set("zf.sessions.u1", "keep");
		const store = createPaletteStore(kv);
		store.save("u1", emptyState());
		store.clear();
		expect(kv.getAllKeys()).toEqual(["zf.sessions.u1"]);
	});
});
