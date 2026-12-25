import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { UI } from "../../core/palette";
import type { Task } from "../lib/types";
import { USES, abbr, instants, slim, widgetData } from "./build";

const at = (h: number, m = 0, d = 16) => new Date(2026, 10, d, h, m).getTime();
const task = (id: string, title: string, s: number, e: number, x: Partial<Task> = {}): Task =>
  ({ id, title, kind: "study", source: "user", effort: (e - s) / 60000, start: s, end: e, createdAt: 0, ...x });
const art = "file:///w/";
const tasks = [
  task("a", "Ôn Giải tích", at(14, 20), at(14, 30)),
  task("b", "Báo cáo nhóm", at(16), at(17), { deadline: at(23, 59) }),
  task("c", "Cơ sở dữ liệu", at(17, 30), at(19), { fixed: "lecture" }),
  task("d", "Xong rồi", at(9), at(10), { doneAt: at(10) }),
  task("e", "Cấu trúc dữ liệu", at(7, 0, 17), at(9, 30, 17), { fixed: "lecture" }),
  task("x", "Thi Giải tích 2", at(8, 0, 27), at(10, 0, 27), { fixed: "exam" }),
];

it("builds the mockup's day", () => {
  const w = widgetData(tasks, at(14, 25), art, ["b"]);
  expect(w.next).toMatchObject({ id: "a", big: "5p", small: "đến 14:30", mins: "5′", fill: 0.5 }); // the running block: the card is the one on now
  expect(w.rows.map((r) => [r.id, r.check, r.done])).toEqual([["b", false, true], ["c", false, false]]); // rows are the day less the next card
  expect(w.summary).toBe("2 việc, 1 buổi học");
  expect(w.doneLabel).toBe("Xong (1)");
  expect(w.tomorrow).toBe("Mai: Cấu trúc dữ liệu 7:00");
  expect(widgetData(tasks, at(10, 0, 24), art).tomorrow).toBe("T6: Thi Giải tích 2 8:00");
  expect(widgetData(tasks, at(10, 0, 21), art).tomorrow).toBe("T6 27/11: Thi Giải tích 2 8:00");
  expect(w.exam).toMatchObject({ title: "Giải tích 2", big: "11 ngày", inline: "Thi GT2 còn 11 ngày", fill: 1 - 11 / 28 });
  expect(w.count).toBe("2 việc");
});

it("empties after the last item and schedules each boundary", () => {
  expect(widgetData(tasks, at(20), art).next).toBeUndefined();
  const ts = instants(tasks, at(14, 22));
  expect(ts).toContain(at(14, 30));
  expect(ts).toContain(at(0, 0, 17));
  expect(ts.every((t, i) => i === 0 || t > ts[i - 1])).toBe(true);
});

it("the lock ring is the share of the running block done: empty before it starts, half at the middle", () => {
  expect(widgetData(tasks, at(14, 10), art).next!.ring).toBe(0); // not begun: empty, the number says the minutes to the start
  expect(widgetData(tasks, at(14, 25), art).next!.ring).toBeCloseTo(0.5); // 14:20-14:30 at 14:25
});

it("the timeline steps through a running block so the ring can reach its end", () => {
  const ts = instants(tasks, at(14, 21)).map((x) => new Date(x).getHours() * 60 + new Date(x).getMinutes());
  expect(ts).toEqual(expect.arrayContaining([14 * 60 + 24, 14 * 60 + 27, 14 * 60 + 30]));
});

it("counts down to an upcoming start, as the mockup at 14:20", () => {
  const w = widgetData(tasks, at(14, 10), art);
  expect(w.next).toMatchObject({ id: "a", big: "10p", small: "đến 14:20", mins: "10′", rect: "14:20, còn 10p", left: "còn 10p" }); // the earliest upcoming today by start
  expect(w.next!.fill).toBeCloseTo(5 / 6); // time left: charges over the last hour to the start
  expect(widgetData(tasks, at(12), art).next!.fill).toBe(0); // more than an hour out: empty, never full
});

it("shortens course names like students do", () => {
  expect(abbr("Giải tích 2")).toBe("GT2");
  expect(abbr("Cơ sở dữ liệu")).toBe("CSDL");
  expect(abbr("Triết")).toBe("Triết");
});

it("turns an empty today to the next day with anything", () => {
  const done = widgetData(tasks, at(20), art);
  expect(done.rows).toEqual([]);
  expect(done.doneCount).toBe("1 việc xong");
  expect([done.aheadHead, done.aheadCount, done.ahead.map((r) => r.id)]).toEqual(["Mai", "1 buổi học", ["e"]]);
  // A free Thursday: no done count; the 27th's exam is 8 days out, past the week, so the head carries its date.
  const free = widgetData(tasks, at(10, 0, 19), art);
  expect([free.doneCount, free.dayName, free.aheadHead]).toEqual(["", "T5 19", "T6 27/11"]);
  // Nothing ahead at all: no head, the widget shows the try-saying prompt instead.
  expect(widgetData(tasks, at(10, 0, 28), art).aheadHead).toBe("");
  expect(widgetData(tasks, at(10, 0, 24), art).aheadHead).toBe("T6");
  expect(free.exam).toMatchObject({ n: "8", unit: "ngày nữa" });
  expect(widgetData(tasks, at(7, 0, 27), art).exam).toMatchObject({ n: "8:00", unit: "hôm nay" });
});

it("the timeline runs through the end of tomorrow, so it never freezes on yesterday", () => {
  const ts = instants(tasks, at(20));
  expect(ts[ts.length - 1]).toBe(at(0, 0, 18));
  expect(ts).toContain(at(7, 0, 17)); // tomorrow's lecture start
  expect(ts.length).toBeLessThan(250);
  expect(widgetData(tasks, at(7, 30, 17), art).next?.id).toBe("e");
});

it("keeps the medium head to one figure however packed the day", () => {
  // 12 tasks and 4 classes on the 18th: never "12 việc, 4 buổi học", which overflows the ~21-character head.
  const packed = [
    ...Array.from({ length: 12 }, (_, i) => task(`p${i}`, `Việc ${i}`, at(6 + i, 0, 18), at(6 + i, 30, 18))),
    ...Array.from({ length: 4 }, (_, i) => task(`l${i}`, `Môn ${i}`, at(7 + i, 30, 18), at(8 + i, 0, 18), { fixed: "lecture" })),
  ];
  const w = widgetData(packed, at(20, 0, 17), art);
  expect([w.aheadHead, w.aheadCount]).toEqual(["Mai", "12 việc"]);
  expect(w.ahead).toHaveLength(3);
  expect((w.aheadHead + w.aheadCount).length).toBeLessThanOrEqual(21);
  // A classes-only day reads in classes, not "0 việc".
  expect(widgetData(packed.filter((x) => x.fixed), at(7, 0, 18), art).count).toBe("4 buổi học");
});

it("tops the medium list up with next-up from later days, the day in the time column", () => {
  // 14:25 on the 16th: one row left today (c; b is ticked but still listed), then tomorrow's class and the 27th's exam.
  const w = widgetData(tasks, at(14, 25), art);
  expect(w.more.map((r) => [r.id, r.time])).toEqual([["e", "Mai 7:00"]]); // b and c fill two of the three rows
  // Tomorrow showing on the right: next-up starts after it, this week's day short ("T6 08:00").
  const fri = widgetData([...tasks, task("f", "Họp nhóm", at(8, 0, 20), at(9, 0, 20))], at(20), art);
  expect(fri.more.map((r) => [r.id, r.time])).toEqual([["f", "T6 8:00"], ["x", "27/11"]]);
});

it("gives each iOS widget only its fields, an entry only where they change", () => {
  const tl = instants(tasks, at(14, 22)).map((t) => ({ date: new Date(t), props: widgetData(tasks, t, art) }));
  expect(slim(tl, USES.ZenTalk)).toHaveLength(1);
  expect(slim(tl, USES.ZenScan)).toHaveLength(1);
  const next = slim(tl, USES.ZenNext);
  expect(Object.keys(next[0].props).sort()).toEqual([...USES.ZenNext].sort());
  // every change survives: each kept entry differs from the one before, and the countdown at 14:25 is still there
  expect(next.every((e, i) => i === 0 || JSON.stringify(e.props) !== JSON.stringify(next[i - 1].props))).toBe(true);
  expect(next.some((e) => e.date.getTime() === at(14, 30))).toBe(true); // 15-min ticks: 14:25 is no longer an instant
  expect(slim(tl, USES.ZenToday).length).toBeLessThanOrEqual(tl.length);
});

it("a day of daily series sends three rows, today's first then next-up, and stays small", () => {
  const many: Task[] = [];
  for (let s = 0; s < 8; s++) for (let d = 0; d < 60; d++) many.push(task(`s${s}d${d}`, `Đọc sách ${s}`, at(7 + 2 * s, 0, 16 + d), at(7 + 2 * s, 30, 16 + d)));
  const w = widgetData(many, at(8, 3), art);
  expect([w.rows.length, w.ahead.length, w.more.length]).toEqual([3, 0, 0]);
  const late = widgetData(many, at(20, 40), art); // 21:00 is next, 21:00 is the last today: no rows, tomorrow's three
  expect([late.rows.length, late.ahead.length, late.more.length]).toEqual([0, 3, 0]);
  const tl = instants(many, at(8, 3)).map((t) => ({ date: new Date(t), props: widgetData(many, t, art) }));
  expect(JSON.stringify(slim(tl, USES.ZenToday)).length).toBeLessThan(250_000);
});

it("every widgets.html state still fills three slots (rows, then next-up, then the layout's try-saying lines)", () => {
  const slots = (w: ReturnType<typeof widgetData>) => [...(w.rows.length ? w.rows : w.ahead), ...w.more].slice(0, 3).map((r) => r.id);
  const lab = (d: number) => task("lab", "Nộp Lab 3", at(22, 0, d), at(22, 30, d));
  const t1 = task("t1", "Ôn Giải tích", at(15, 0, 17), at(16, 0, 17));
  const cs = task("cs", "Cấu trúc dữ liệu", at(7, 0, 17), at(9, 0, 17), { fixed: "lecture" });
  const now = at(14, 20), a = task("a", "Ôn Giải tích", at(14, 30), at(15));
  // Today, a few left: one row today, the two free slots take later days.
  expect(slots(widgetData([a, task("b", "Báo cáo nhóm", at(16), at(17)), cs, lab(18)], now, art))).toEqual(["b", "cs", "lab"]);
  // Today, last one: next keeps the left, tomorrow's three fill the right.
  expect(slots(widgetData([a, cs, t1, lab(17), lab(19)], now, art))).toEqual(["cs", "t1", "lab"]);
  // Little ahead: tomorrow has one, nothing after: one row, the layout adds two try lines.
  expect(slots(widgetData([a, t1], now, art))).toEqual(["t1"]);
  // Today, free / all done: nothing left today, tomorrow on the right.
  expect(slots(widgetData([cs, t1], now, art))).toEqual(["cs", "t1"]);
  // Nothing ahead at all: no rows, the layout shows its three try lines.
  expect(slots(widgetData([], now, art))).toEqual([]);
});

it("maps task kinds and fixed types onto the mobile app's art palettes", () => {
  const now = at(8, 0);
  const items = [
    task("w1", "Ca làm thêm", at(9), at(11), { kind: "work" }),
    task("c1", "Dọn phòng", at(13), at(14), { kind: "chores" }),
    task("s1", "Viết nhật ký", at(15), at(16), { kind: "self" }),
    task("ex1", "Thi Giải tích", at(17), at(19), { fixed: "exam" }),
  ];
  const d = widgetData(items, now);
  expect(d.next?.type).toBe("night");
  expect(d.rows.map((r) => [r.id, r.type, r.check])).toEqual([
    ["c1", "exam", false],
    ["s1", "clay", false],
    ["ex1", "exam", false],
  ]);
});

it("rows and next carry the app's kind, not the art: chores share the exam art but are a task", () => {
  const w = widgetData([
    task("l", "Triết", at(8), at(9), { fixed: "lecture" }), task("c", "Dọn phòng", at(10), at(11), { kind: "chores" }),
    task("p", "Ôn thi", at(12), at(13), { forId: "dlu:x" }), task("e", "Thi Triết", at(14), at(15), { fixed: "exam" }),
  ], at(7));
  expect([w.next!.kind, ...w.rows.map((r) => r.kind)]).toEqual(["lec", "task", "study", "exam"]);
});

// The widget bundles cannot import the palette, so each keeps a copy; this keeps the copies from drifting.
it("widget colours are core/palette.ts's, and both Android glyph sets match", () => {
  const src = (f: string) => readFileSync(`src/zen/widgets/${f}.android.tsx`, "utf8");
  for (const f of ["ZenNext", "ZenToday", "ZenExam", "ZenScan", "ZenTalk"]) for (const m of [UI.light, UI.dark]) {
    expect(src(f)).toContain(`bg: "${m.background}", ink: "${m.foreground}", muted: "${m.mutedForeground}"`);
    expect(src(f)).toContain(`card: "${m.card}"`);
  }
  for (const m of [UI.light, UI.dark]) {
    expect(src("ZenExam")).toContain(`["${m.kindExam}", "${m.kindExamInk}"]`);
    for (const [k, v] of [["lec", "Lec"], ["asg", "Asg"], ["exam", "Exam"], ["study", "Study"], ["task", "Task"], ["dnd", "Dnd"], ["hol", "Hol"]] as const)
      for (const f of ["ZenNext.android", "ZenToday.android", "ZenNext.ios", "ZenToday.ios"]) expect(readFileSync(`src/zen/widgets/${f}.tsx`, "utf8")).toContain(`${k}: ["${m[`kind${v}`]}", "${m[`kind${v}Ink`]}"]`);
  }
  const shapes = (f: string) => src(f).match(/const shapes[^;]+;/)![0];
  expect(shapes("ZenNext")).toBe(shapes("ZenToday"));
});

it("an all-day event is a \"Cả ngày\" row after the timed ones, never the countdown or a counted task", () => {
  const noel = task("n", "Giáng sinh", at(0), at(0, 0, 17), { fixed: "busy" });
  const w = widgetData([noel, ...tasks], at(14, 25), art);
  expect(w.next?.id).toBe("a");
  expect(w.rows.map((r) => [r.id, r.time])).toEqual([["b", "16:00"], ["c", "17:30"], ["n", "Cả ngày"]]);
  expect(w.rows[2].kind).toBe("hol"); // the all-day badge, not "Giờ bận"
  expect(w.count).toBe("2 việc");
  // Alone on the day: nothing to count down, and tomorrow still tops the list up.
  const alone = widgetData([noel, tasks[4]], at(10), art);
  expect([alone.next, alone.count, alone.rows.map((r) => r.id), alone.more.map((r) => r.time)]).toEqual([undefined, "", ["n"], ["Mai 7:00"]]);
  // Seen from the day before: no "0:00" anywhere.
  const eve = widgetData([noel], at(10, 0, 15), art);
  expect([eve.tomorrow, eve.aheadCount, eve.ahead[0].time]).toEqual(["Mai: Giáng sinh", "", "Cả ngày"]);
  expect(widgetData([noel, task("t", "Đọc sách", at(20, 0, 15), at(21, 0, 15)), task("u", "Gym", at(21, 0, 15), at(22, 0, 15))], at(10, 0, 15), art).more[0].time).toBe("Mai");
});

it("the medium list is headed \"Tiếp theo\", since later days top it up", () => {
  for (const f of ["ios", "android"]) expect(readFileSync(`src/zen/widgets/ZenToday.${f}.tsx`, "utf8")).toContain('!later ? ["Tiếp theo", p.count ?? ""]');
});
