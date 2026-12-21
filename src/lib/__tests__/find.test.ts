import type { Session } from "@/shared";
import { describe, expect, it } from "vitest";
import { asked, found, type Hit, type Kind, parse, suggest } from "@/lib/find";

// Tuesday 15 December 2026, 10:00 local.
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const NOW = at(15, 10);

function hit(title: string, start: number, kind: Kind = "plan", o: { deadline?: number; done?: boolean; location?: string | null } = {}): Hit {
	return {
		session: { id: `${title}-${start}`, title, location: o.location ?? null, completedAt: o.done ? "2026-12-14T00:00:00Z" : null } as Session,
		kind,
		start,
		end: start + 60 * 60_000,
		deadline: o.deadline,
	};
}

const titles = (r: ReturnType<typeof found>) => r.flatMap((g) => g.xs.map((x) => x.session.title));

describe("parse", () => {
	it("reads 'thi' as an exam type", () => {
		expect(parse("thi").types.map((c) => c.type)).toEqual(["exam"]);
	});

	it("reads 'hạn chưa xong' as a deadline, not done", () => {
		const q = parse("hạn chưa xong");
		expect(q.due).toBe(true);
		expect(q.status).toBe("live");
	});

	it("reads 'mỗi tuần' as a repeat", () => {
		expect(parse("gym mỗi tuần")).toMatchObject({ repeat: true, words: ["gym"] });
	});

	it("keeps 'csdl' as a loose word", () => {
		expect(parse("csdl").words).toEqual(["csdl"]);
	});

	it("asks nothing of an empty query", () => {
		const q = parse("   ");
		expect(asked(q)).toBe(false);
		expect(found([hit("Toán", at(16, 9))], q, NOW)).toEqual([]);
	});
});

describe("found", () => {
	it("finds exams only for 'thi'", () => {
		const hs = [hit("Giải tích", at(22, 9), "exam"), hit("Vẽ", at(22, 10)), hit("Ôn thi", at(16, 9), "exam_prep")];
		expect(titles(found(hs, parse("thi"), NOW))).toEqual(["Ôn thi", "Giải tích"]);
	});

	it("finds an open task with a deadline, skipping done ones", () => {
		const fri = at(18, 23);
		const hs = [hit("Bài tập", at(17, 9), "plan", { deadline: fri }), hit("Bài cũ", at(17, 9), "plan", { deadline: fri, done: true }), hit("Khác", at(17, 9))];
		expect(titles(found(hs, parse("hạn chưa xong"), NOW))).toEqual(["Bài tập"]);
	});

	it("matches a course by its initials", () => {
		const hs = [hit("Cơ sở dữ liệu", at(16, 9)), hit("Toán", at(16, 9))];
		expect(titles(found(hs, parse("csdl"), NOW))).toEqual(["Cơ sở dữ liệu"]);
	});

	it("lists today onward ascending, then past days newest first", () => {
		const hs = [hit("Bài cũ", at(10, 9)), hit("Bài mới", at(12, 9)), hit("Bài nay", at(15, 9)), hit("Bài sau", at(20, 9))];
		expect(titles(found(hs, parse("bài"), NOW))).toEqual(["Bài nay", "Bài sau", "Bài mới", "Bài cũ"]);
	});
});

describe("suggest", () => {
	it("returns only searches that find something", () => {
		const hs = [
			hit("Giải tích", at(22, 9), "exam"),
			hit("Giải tích", at(23, 9), "exam"),
			hit("Cơ sở dữ liệu", at(16, 20)),
			hit("Bài tập", at(17, 9), "plan", { deadline: at(18, 23) }),
		];
		const out = suggest(hs, NOW, "vi");
		expect(out.length).toBeGreaterThan(0);
		for (const s of out) expect(titles(found(hs, parse(s.q), NOW)).length).toBeGreaterThan(0);
	});
});

describe("found with the words already checked", () => {
	const hs = [hit("Ôn luyện", at(22, 9), "exam"), hit("Giảng", at(22, 10), "lecture")];
	it("skips the words but keeps the cue filter", () => {
		expect(titles(found(hs, parse("thi giai tich"), NOW, true))).toEqual(["Ôn luyện"]);
	});
	it("drops the exam when the words are not checked", () => {
		expect(titles(found(hs, parse("thi giai tich"), NOW))).toEqual([]);
	});
});
