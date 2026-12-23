import { beforeEach, describe, expect, it } from "vitest";
import { type Conflict, conflictOf, type Due, plusDays, type Row } from "../home/edit";
import { setLanguage } from "../i18n";

beforeEach(() => setLanguage("vi"));

// The prototype's own week, today T2 14/12/2026 15:15.
const today = "2026-12-14";
const ctx = { today, now: 915 };
const hm = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const HDH: Due = { date: "2027-01-05", at: 1439 };
const CSDL: Due = { date: "2026-12-18", at: hm("07:30") };
const row = (id: string, date: string, time: string, len: number, title: string, over: Partial<Row> = {}): Row => ({
	id,
	title,
	date,
	start: hm(time),
	end: hm(time) + len,
	fixed: false,
	series: false,
	done: false,
	due: null,
	...over,
});
const fixed = { fixed: true };
const seed = (): Row[] => [
	row("t1", today, "07:00", 30, "Đọc chương 4 mạng máy tính", { done: true }),
	row("c1", today, "13:00", 100, "Lập trình thiết bị di động", fixed),
	row("t3", today, "15:00", 60, "Ôn cơ sở dữ liệu", { due: CSDL }),
	row("t4", today, "19:30", 90, "Viết báo cáo hệ điều hành", { due: HDH }),
	row("t5", today, "21:30", 30, "Chạy bộ"),
	row("en1", today, "18:00", 90, "Tiếng Anh", { fixed: true, series: true }),
	row("c2", "2026-12-15", "07:30", 150, "Cấu trúc dữ liệu", fixed),
	row("t6", "2026-12-15", "20:00", 90, "Viết báo cáo hệ điều hành", { due: HDH }),
	row("c3", "2026-12-16", "13:00", 100, "Lập trình thiết bị di động", fixed),
	row("t7", "2026-12-16", "19:00", 60, "Ôn cơ sở dữ liệu", { due: CSDL }),
	row("c4", "2026-12-17", "07:30", 150, "Cấu trúc dữ liệu", fixed),
	row("t8", "2026-12-17", "20:00", 60, "Ôn cơ sở dữ liệu", { due: CSDL }),
	row("en2", "2026-12-17", "18:00", 90, "Tiếng Anh", { fixed: true, series: true }),
	row("ex1", "2026-12-18", "07:30", 90, "Thi cơ sở dữ liệu", fixed),
];
/** Edits `id` as the sheet would: its row is changed in the list, then asked about. */
function ask(id: string, over: Partial<Row>, more: Row[] = [], opts: { asked?: boolean; kept?: ("due" | "overlap")[] } = {}): Conflict | null {
	const rows = [...seed(), ...more];
	const self = { ...(rows.find((r) => r.id === id) as Row), ...over };
	return conflictOf(self, (d) => rows.filter((r) => r.date === d), { ...ctx, asked: opts.asked, kept: new Set(opts.kept) });
}
const shown = (c: Conflict | null) =>
	c &&
	[
		c.line,
		...c.choices.map((x) =>
			x.act === "move" ? `${x.label} [${x.moves.map((m) => `${m.title.toLowerCase()} ${m.from.start}>${m.to.start}`).join("; ")}]` : x.label,
		),
	].join(", ");
const at = (title: string, a: string, b: string) => `${title} ${hm(a)}>${hm(b)}`;
const edit = (id: string, time: string, len: number) => ({ start: hm(time), end: hm(time) + len });

describe("conflictOf", () => {
	it("moves the less urgent one: the run, and offers late", () => {
		expect(shown(ask("t4", edit("t4", "20:30", 90)))).toBe(`Trùng giờ với chạy bộ, Dời lịch [${at("chạy bộ", "21:30", "22:00")}], Giữ nguyên, Trễ đến 6/1`);
	});
	it("moves itself when it can wait longer, without late", () => {
		expect(shown(ask("t5", edit("t5", "20:00", 30)))).toBe(`Trùng giờ với viết báo cáo hệ điều hành, Dời lịch [${at("chạy bộ", "20:00", "21:00")}], Giữ nguyên`);
	});
	it("never moves a series sitting", () => {
		expect(shown(ask("t4", edit("t4", "18:00", 90)))).toBe(`Trùng giờ với tiếng Anh, Dời lịch [${at("viết báo cáo hệ điều hành", "18:00", "19:30")}], Giữ nguyên`);
	});
	it("asks again for a deadline before the sitting", () => {
		const c = ask("t8", { due: { date: "2026-12-16", at: 1440 } }, [], { asked: true });
		expect(shown(c)).toContain("Trễ hạn T4 16/12, Dời lịch [ôn cơ sở dữ liệu");
		expect(c?.id).toBe("due");
		expect(c?.choices.map((x) => x.act)).toEqual(["move", "keep"]);
		expect(c?.choices[0].moves[0]).toMatchObject({ from: { date: "2026-12-17", start: 1200 }, to: { date: "2026-12-16", start: 1200 } });
	});
	it("moves two others, one after the other", () => {
		const call = row("d2", today, "22:00", 30, "Gọi về nhà");
		const c = ask("t4", edit("t4", "20:00", 180), [call]);
		expect(c?.line).toBe("Trùng giờ với 2 việc");
		expect(c?.choices[0].moves.map((m) => m.to.start)).toEqual([hm("23:00"), hm("23:30")]);
	});
	it("offers only keep and late when nothing is left before the deadline", () => {
		const talk = row("d1", today, "18:00", 150, "Làm bài thuyết trình", { due: { date: today, at: 1200 } });
		const rows = [...seed(), talk];
		const got = conflictOf(talk, (d) => rows.filter((r) => r.date === d && r.id !== "d1"), ctx);
		expect(got?.choices.map((x) => x.act)).toEqual(["keep", "late"]);
		expect(got?.choices[1].label).toBe("Trễ đến T3");
	});
	it("asks nothing without an overlap", () => expect(ask("t4", {})).toBeNull());
	it("stays quiet after keep", () => {
		expect(ask("t4", edit("t4", "20:30", 90), [], { kept: ["overlap"] })).toBeNull();
		expect(ask("t8", { due: { date: "2026-12-16", at: 1440 } }, [], { asked: true, kept: ["due"] })).toBeNull();
	});
	it("ignores a finished row", () => expect(ask("t4", edit("t4", "07:00", 60))).toBeNull());
	it("moves this one clear of all when another is fixed and mixed with a free one", () => {
		const call = row("d2", today, "19:00", 30, "Gọi về nhà");
		const c = ask("t5", edit("t5", "19:00", 30), [call]);
		expect(c?.line).toBe("Trùng giờ với 2 việc");
		expect(c?.choices[0].moves.map((m) => m.id)).toEqual(["t5"]);
	});
	it("moves a task to the next days when its week is full", () => {
		const rows = [...seed()];
		for (let n = 0; n < 14; n++) rows.push(row(`f${n}`, plusDays(today, n), "06:00", 1080, "Kín", fixed));
		const self = { ...(rows.find((r) => r.id === "t5") as Row), ...edit("t5", "20:00", 30) };
		const c = conflictOf(self, (d) => rows.filter((r) => r.date === d), ctx);
		expect(c?.choices.map((x) => x.act)).toEqual(["keep"]);
	});
});
