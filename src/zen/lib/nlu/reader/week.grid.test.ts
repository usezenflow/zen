import { describe, expect, it } from "vitest";
import { read } from "./reader";

// "3 buổi trong tuần sau": that many sessions, all inside next week; never one task, never a weekly repeat without an end
const REFS = [15, 16, 18, 21].map((d) => ({ y: 2026, m: 11, d, h: 9, mi: 0 }));
const NEXT_MON: Record<number, number> = { 15: 16, 16: 23, 18: 23, 21: 23 };

describe("n sessions next week", () => {
  for (const ref of REFS)
    for (const n of [1, 2, 3, 4, 5])
      for (const unit of ["buổi", "lần"])
        for (const mid of [" trong ", " "])
          for (const week of ["tuần sau", "tuần tới"]) {
            const text = `đọc code zf ${n} ${unit}${mid}${week}`;
            it(`${ref.d}/11: ${text}`, () => {
              const r = read(text, { source: "typed", ref });
              expect(r.items).toHaveLength(1);
              const x = r.items[0];
              expect(x.title).toBe("Đọc code zf");
              expect(x.rrule).toMatch(new RegExp(`^FREQ=WEEKLY;BYDAY=[A-Z,]+;COUNT=${n}$`));
              expect(x.rrule!.split("BYDAY=")[1].split(";")[0].split(",")).toHaveLength(n);
              const mon = NEXT_MON[ref.d];
              expect(x.notBefore).toBe(`2026-11-${mon} 00:00`);
              expect(x.deadline).toBe(`2026-11-${mon + 6} 23:59`);
            });
          }

  it("a rate stays an open weekly repeat", () => {
    const r = read("đọc code zf 3 buổi một tuần", { source: "typed", ref: REFS[0] });
    expect(r.items[0].rrule).toBe("FREQ=WEEKLY;BYDAY=MO,WE,FR");
  });
});

describe("spoken counts", () => {
  const ref = REFS[2];
  for (const [w, n] of [["một", 1], ["hai", 2], ["ba", 3], ["bốn", 4], ["năm", 5]] as const)
    for (const unit of ["buổi", "lần"]) {
      it(`${w} ${unit} trong tuần sau`, () => {
        const x = read(`đọc code zf ${w} ${unit} trong tuần sau`, { source: "typed", ref }).items[0];
        expect(x.title).toBe("Đọc code zf");
        expect(x.rrule).toMatch(new RegExp(`;COUNT=${n}$`));
      });
      it(`${w} ${unit} một tuần`, () => {
        const x = read(`đọc code zf ${w} ${unit} một tuần`, { source: "typed", ref }).items[0];
        expect(x.title).toBe("Đọc code zf");
        expect(x.rrule).toMatch(/^FREQ=WEEKLY;BYDAY=[A-Z,]+$/);
      });
    }
});

// "3 buổi trong tuần này": that many sessions in the days left, Sunday last; a day with several has them in different parts
describe("n sessions this week", () => {
  const DOW = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  for (const d of [16, 17, 18, 19, 20, 21, 22])
    for (const h of [7, 10, 15, 19, 21, 23])
      for (const n of [1, 2, 3, 4, 5, 6, 7])
        for (const text of [`đọc code zf ${n} buổi trong tuần này`, `đọc code zf ${n} lần tuần này`]) {
          it(`${DOW[new Date(2026, 10, d).getDay()]} ${d}/11 ${h}h: ${text}`, () => {
            const ref = { y: 2026, m: 11, d, h, mi: 0 };
            const items = read(text, { source: "typed", ref }).items;
            const lastDay = d + ((7 - new Date(2026, 10, d).getDay()) % 7);
            const keys = new Set<string>();
            for (const x of items) {
              expect(x.title).toBe("Đọc code zf");
              expect(x.rrule).toBeUndefined();
              const day = +x.notBefore!.slice(8, 10);
              expect(day).toBeGreaterThanOrEqual(d);
              expect(day).toBeLessThanOrEqual(lastDay);
              expect(x.deadline).toBe(`${x.notBefore!.slice(0, 10)} 23:59`);
              const perDay = items.filter((y) => y.notBefore === x.notBefore);
              // one a day has no part; several each have their own
              if (perDay.length === 1) expect(x.windows).toBeUndefined();
              else expect(x.windows).toHaveLength(1);
              keys.add(`${day}|${x.windows?.[0]}`);
              // today never gets a part already over
              if (day === d && x.windows) expect({ MORNING: 11, AFTERNOON: 18, NIGHT: 22 }[x.windows[0] as string]! - 1).toBeGreaterThanOrEqual(h);
            }
            expect(keys.size).toBe(items.length);
            const days = lastDay - d + 1;
            const room = (days - 1) * 3 + [11, 18, 22].filter((e) => e - 1 >= h).length;
            const todayOpen = room > (days - 1) * 3;
            const daysOpen = days - (todayOpen ? 0 : 1);
            if (!room) expect(items).toHaveLength(1);
            else expect(items).toHaveLength(Math.min(n, room));
            // never two on one day while a day of the week is still free
            if (n <= daysOpen) expect(new Set(items.map((x) => x.notBefore)).size).toBe(n);
          });
        }

  it("Monday, 3 sessions: Mon, Wed, Fri", () => {
    const r = read("đọc code zf ba buổi trong tuần này", { source: "typed", ref: { y: 2026, m: 11, d: 16, h: 9, mi: 0 } });
    expect(r.items.map((x) => x.notBefore)).toEqual(["2026-11-16 00:00", "2026-11-18 00:00", "2026-11-20 00:00"]);
  });

  it("Saturday, 5 sessions: Sunday takes all three parts", () => {
    const r = read("đọc code zf 5 buổi trong tuần này", { source: "typed", ref: { y: 2026, m: 11, d: 21, h: 9, mi: 0 } });
    expect(r.items.map((x) => `${x.notBefore!.slice(8, 10)} ${x.windows?.join() ?? ""}`).sort()).toEqual(["21 MORNING", "21 NIGHT", "22 AFTERNOON", "22 MORNING", "22 NIGHT"]);
  });
});

// "trong tuần 3 buổi sáng hoặc tối" in any order, with or without commas: that many sessions in the days left, in either part, never a repeat
describe("n sessions this week in either part", () => {
  const WEEKS = ["trong tuần", "tuần này", "trong tuần này", "trong tuan"];
  const PARTS = ["sáng hoặc tối", "buổi sáng hoặc buổi tối", "sáng/tối", "sáng hay tối", "sang hoac toi"];
  // Friday 1/1/2027 just after midnight, the evening before it, and the Tuesday morning
  const REFS = [{ y: 2027, m: 1, d: 1, h: 0, mi: 10 }, { y: 2026, m: 12, d: 31, h: 23, mi: 50 }, { y: 2026, m: 12, d: 29, h: 9, mi: 0 }];
  const check = (text: string, ref: (typeof REFS)[number]) => {
    const { items } = read(text, { source: "typed", ref });
    expect(items.map((x) => x.title), text).toEqual(Array(3).fill("Plan mini podcast"));
    for (const x of items) {
      expect(x.rrule, text).toBeUndefined();
      expect(x.windows, text).toEqual(["MORNING", "NIGHT"]);
      expect(x.durationMinutes, text).toBe(90);
      expect(x.deadline! <= "2027-01-03 23:59", text).toBe(true);
    }
    expect(new Set(items.map((x) => x.notBefore)).size, text).toBe(3);
  };
  it.each(REFS)("$d/$m $h:$mi", (ref) => {
    for (const w of WEEKS) for (const p of PARTS) for (const sep of [" ", ", "])
      for (const order of [[w, "3 buổi", p], ["3 buổi", w, p], ["3 buổi", p, w], [p, "3 buổi", w], [p, w, "3 buổi"], [w, p, "3 buổi"]])
        check(`plan mini podcast ${order.join(sep)}`, ref);
    for (const text of ["plan mini podcast, trong tuần, 3 buổi, sáng hoặc tối", "trong tuần plan mini podcast 3 buổi sáng hoặc tối", "tuần này plan mini podcast 3 buổi, sáng hoặc tối", "trong tuần 3 buổi sáng hoặc tối plan mini podcast", "plan mini podcast this week 3 sessions morning or evening", "plan mini podcast 3 sessions this week, morning or evening", "plan mini podcast this week, 3 sessions, mornings or evenings", "plan mini podcast 3 sessions this week in the morning or evening"])
      check(text, ref);
  });
  it.each(["tập gym tuần 3 buổi sáng hoặc tối", "tập gym mỗi tuần 3 buổi sáng hoặc tối", "tập gym 3 buổi sáng hoặc tối một tuần"])("%s stays a weekly repeat", (text) => {
    expect(read(text, { source: "typed", ref: REFS[0] }).items).toMatchObject([{ title: "Tập gym", rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR", windows: ["MORNING", "NIGHT"] }]);
  });
  const at = (text: string) => read(text, { source: "typed", ref: REFS[0] }).items;
  it.each(["viết báo cáo, trong tuần 3 buổi tập gym", "viết báo cáo, 3 buổi tuần này tập gym", "viết báo cáo, tập gym 3 buổi trong tuần", "viết báo cáo, tập gym trong tuần 3 buổi sáng hoặc tối"])("%s keeps both tasks", (text) => {
    const got = at(text);
    expect(got.filter((x) => x.title === "Tập gym").map((x) => x.notBefore)).toEqual(["2027-01-01 00:00", "2027-01-02 00:00", "2027-01-03 00:00"]);
    const report = got.filter((x) => x.title === "Viết báo cáo");
    expect(report).toHaveLength(1);
    // never one session's day or its part
    expect(report[0].notBefore).toBe("2027-01-01 00:00");
    expect(report[0].windows).toBeUndefined();
  });
  it.each(["plan mini podcast 3 buổi tuần này lúc 8h tối", "plan mini podcast trong tuần 3 buổi 8h tối", "plan mini podcast, 3 buổi tuần này lúc 8h tối"])("%s is that clock on three days, never every week", (text) => {
    expect(at(text).map((x) => [x.title, x.startsAt, x.rrule])).toEqual(["01", "02", "03"].map((d) => ["Plan mini podcast", `2027-01-${d} 20:00`, undefined]));
    // at 21:00 on Friday only the weekend is left
    expect(read(text, { source: "typed", ref: { ...REFS[0], h: 21 } }).items.map((x) => x.startsAt)).toEqual(["2027-01-02 20:00", "2027-01-03 20:00"]);
  });
  it("on Sunday the week has one day left", () => {
    const sun = { y: 2027, m: 1, d: 3, h: 9, mi: 0 };
    expect(read("plan mini podcast 3 buổi tuần này lúc 8h tối", { source: "typed", ref: sun }).items.map((x) => x.startsAt)).toEqual(["2027-01-03 20:00"]);
    for (const x of read("plan mini podcast trong tuần 3 buổi sáng hoặc tối", { source: "typed", ref: sun }).items) expect([x.notBefore!.slice(0, 10), x.deadline, x.rrule]).toEqual(["2027-01-03", "2027-01-03 23:59", undefined]);
  });
  it.each([["chạy bộ chiều hoặc tối", "Chạy bộ"], ["chạy bộ, chiều hoặc tối", "Chạy bộ"], ["tập gym sáng hoặc tối", "Tập gym"], ["tập gym, sáng/tối", "Tập gym"], ["gọi mẹ tối hoặc sáng", "Gọi mẹ"]])("%s is once, never a repeat", (text, title) => {
    expect(at(text).map((x) => [x.title, x.rrule])).toEqual([[title, undefined]]);
  });
  it("3 buổi tuần này sau 7h tối starts each one after it", () => {
    expect(at("plan mini podcast 3 buổi tuần này sau 7h tối").map((x) => x.notBefore)).toEqual(["2027-01-01 19:00", "2027-01-02 19:00", "2027-01-03 19:00"]);
  });
  it.each(["plan mini podcast tuần này, sáng hoặc tối", "plan mini podcast tuần này, buổi sáng hoặc buổi tối", "plan mini podcast trong tuần này sáng hoặc tối", "plan mini podcast, trong tuần sáng hoặc tối", "plan mini podcast, tuần này sáng hoặc tối", "plan mini podcast sáng hoặc tối trong tuần", "plan mini podcast, buổi sáng hoặc tối tuần này", "plan mini podcast this week, morning or evening", "plan mini podcast tuần này sáng, tối", "plan mini podcast, trong tuần sáng, tối"])("%s is one task, any day of the week left", (text) => {
    const got = at(text);
    expect(got).toMatchObject([{ title: "Plan mini podcast", windows: ["MORNING", "NIGHT"] }]);
    expect(got[0].deadline!.slice(0, 10)).toBe("2027-01-03");
    expect(got[0].notBefore ?? "2027-01-01 00:00").toBe("2027-01-01 00:00");
  });
  it("sáng sớm stays one part", () => {
    expect(at("tập gym tuần này 3 buổi sáng sớm").map((x) => [x.title, x.rrule, x.windows])).toEqual(Array(3).fill(["Tập gym", undefined, ["MORNING"]]));
  });
  it.each(["plan mini podcast, sáng hoặc tối", "plan mini podcast sáng hoặc tối"])("%s is one task today, in either part", (text) => {
    const got = at(text);
    expect(got).toMatchObject([{ title: "Plan mini podcast", windows: ["MORNING", "NIGHT"] }]);
    expect(got[0].deadline).toBe("2027-01-01 23:59");
  });
  it.each(["plan mini podcast trong tuần 3 buổi sáng và tối", "plan mini podcast 3 buổi sáng và tối tuần này"])("%s is three, not three of each", (text) => {
    expect(at(text).map((x) => x.windows)).toEqual(Array(3).fill(["MORNING", "NIGHT"]));
  });
  it.each(["plan mini podcast trong tuần 3 buổi, mỗi buổi 2 tiếng, sáng hoặc tối", "plan mini podcast tuần này 3 buổi sáng hoặc tối, mỗi buổi 2 tiếng"])("%s keeps its length", (text) => {
    expect(at(text).map((x) => [x.title, x.durationMinutes, x.windows])).toEqual(Array(3).fill(["Plan mini podcast", 120, ["MORNING", "NIGHT"]]));
  });
  it.each(["học toán mỗi ngày tuần này", "học toán mỗi ngày trong tuần này", "học toán every day this week", "học toán tuần này mỗi ngày 1 tiếng", "học toán mỗi ngày trước thứ 2"])("%s is a row a day, none of them a repeat", (text) => {
    const got = at(text);
    expect(got.map((x) => [x.title, x.rrule])).toEqual(got.map(() => ["Học toán", undefined]));
    expect(got.slice(0, 3).map((x) => [x.notBefore, x.deadline])).toEqual(["01", "02", "03"].map((d) => [`2027-01-${d} 00:00`, `2027-01-${d} 23:59`]));
  });
  it.each(["học toán mỗi ngày tuần sau", "học toán every day next week", "học toán mỗi tối tuần sau"])("%s ends with that week", (text) => {
    expect(at(text)).toMatchObject([{ title: "Học toán", notBefore: "2027-01-04 00:00", rrule: "FREQ=DAILY;UNTIL=20270110T235959" }]);
  });
  it.each(["học toán mỗi ngày từ tuần sau", "họp nhóm 9h t2 hàng tuần từ tuần sau", "học toán mỗi ngày", "tập thiền mỗi ngày hôm nay", "viết nhật ký hằng ngày tối nay"])("%s has no end", (text) => {
    expect(at(text)[0].rrule).toMatch(/^FREQ=(?!.*(?:UNTIL|COUNT))/);
  });
  it("words beside tuần này keep their meaning", () => {
    expect(at("học toán sau tuần này")).toMatchObject([{ notBefore: "2027-01-04 00:00" }]);
    expect(at("học toán từ tuần này")[0].deadline).toBeUndefined();
    expect(at("thi toán tuần này").map((x) => x.type)).toContain("EXAM");
  });
  it("a part that opens another task stays with it", () => {
    expect(at("học toán tuần này sáng, tối dọn phòng").map((x) => x.title).sort()).toEqual(["Dọn phòng", "Học toán"]);
  });
  it("the count is no part of the title", () => {
    expect(at("plan mini podcast 3 buổi")).toMatchObject([{ title: "Plan mini podcast", durationMinutes: 270, sittingMinutes: 90 }]);
  });
  it.each([
    ["plan mini podcast", 90], ["code web", 90], ["làm đồ án", 120], ["tập yoga", 30], ["dọn phòng", 60], ["plan mini podcast mỗi buổi 2 tiếng", 120],
  ])("%s: a session is %i minutes however its sessions are said", (task, each) => {
    for (const when of ["3 buổi tuần này", "3 buổi tuần sau", "3 buổi/tuần", "3 buổi một tuần"])
      for (const x of at(`${task} ${when}`)) expect([x.durationMinutes, x.sittingMinutes], when).toEqual([each, undefined]);
  });
  it.each(["mỗi ngày", "mỗi ngày tuần này"])("a project done %s is one sitting a day, not the whole of it", (when) => {
    for (const x of at(`làm đồ án ${when}`)) expect([x.durationMinutes, x.sittingMinutes]).toEqual([120, undefined]);
  });
  it("a daily task shorter than a sitting keeps its length", () => {
    expect(at("đọc chương 3 mỗi tối")[0]).toMatchObject({ rrule: "FREQ=DAILY", durationMinutes: 60 });
  });
  it("three parts are one choice, not a count for each", () => {
    for (const parts of ["sáng, chiều hoặc tối", "sáng, chiều, hoặc tối", "sáng, chiều, tối", "sáng chiều hoặc tối"]) for (const text of [`trong tuần 3 buổi ${parts}`, `3 buổi tuần này, ${parts}`, `3 buổi ${parts} tuần này`]) {
      const got = at(`plan mini podcast ${text}`);
      expect(got.map((x) => x.title), text).toEqual(Array(3).fill("Plan mini podcast"));
      expect(new Set(got.map((x) => x.notBefore)).size, text).toBe(3);
    }
  });
  it("a count a day is not the week's", () => {
    const got = at("plan mini podcast mỗi ngày 2 buổi sáng hoặc tối tuần này"); // Friday: three days left
    expect(new Set(got.map((x) => x.notBefore!.slice(0, 10))).size).toBe(3);
  });
  it("tonight takes a session only with room for the whole of it", () => {
    const days = (text: string) => read(text, { source: "typed", ref: { y: 2027, m: 1, d: 1, h: 20, mi: 45 } }).items.map((x) => x.notBefore!.slice(0, 10));
    expect(days("plan mini podcast 2 buổi tối tuần này")).toEqual(["2027-01-02", "2027-01-03"]);
    expect(days("plan mini podcast 2 buổi tối tuần này mỗi buổi 1 tiếng")).toContain("2027-01-01");
  });
  it("next week keeps both parts", () => {
    expect(read("plan mini podcast 3 buổi sáng hoặc tối tuần sau", { source: "typed", ref: REFS[0] }).items).toMatchObject([{ title: "Plan mini podcast", rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=3", windows: ["MORNING", "NIGHT"] }]);
  });
});
