import { describe, expect, it } from "vitest";
import { read } from "./reader";

// A new task's count of sessions, beside the part, days or total said with it. Wednesday 23/12/2026, 10:00.
const REF = { y: 2026, m: 12, d: 23, h: 10, mi: 0 };
const items = (text: string) => read(text, { source: "typed", ref: REF }).items;
const WEEK = /^FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=3$/;

describe("n sessions in a part of the days of a week", () => {
  it.each([
    "học toán 3 buổi tối tuần sau", "hoc toan 3 buoi toi tuan sau", "học toán ba buổi tối tuần sau", "học toán 3 buổi tối trong tuần sau",
    "học toán 3 buổi tuần sau buổi tối", "học toán 3 buổi tuần sau vào buổi tối", "học toán 3 lần buổi tối tuần sau",
  ])("%s is three evenings", (text) => {
    const [x, ...rest] = items(text);
    expect(rest).toEqual([]);
    expect(x.title).toMatch(/^h[oọ]c to[aá]n$/i);
    expect(x.rrule).toMatch(WEEK);
    expect(x).toMatchObject({ windows: ["NIGHT"], durationMinutes: 90, notBefore: "2026-12-28 00:00" });
  });
  it.each(["tuần sau học toán 3 buổi tối", "học toán tuần sau 3 buổi tối"])("%s is three evenings of one task", (text) => {
    expect(items(text)).toMatchObject([{ title: "Học toán", windows: ["NIGHT"], durationMinutes: 270, sittingMinutes: 90, notBefore: "2026-12-28 00:00", deadline: "2027-01-03 22:00" }]);
  });
  it.each(["học toán 3 buổi 8h tối tuần sau", "học toán 3 buổi tối tuần sau lúc 8h"])("%s holds its clock", (text) => {
    expect(items(text)).toMatchObject([{ title: "Học toán", rrule: expect.stringMatching(WEEK), startsAt: "2026-12-28 20:00" }]);
  });
  it("keeps a length said for each", () => {
    expect(items("học toán 3 buổi tối tuần sau, mỗi buổi 45 phút")).toMatchObject([{ title: "Học toán", rrule: expect.stringMatching(WEEK), windows: ["NIGHT"], durationMinutes: 45 }]);
  });
  it.each(["tập gym mỗi tuần 3 buổi tối", "tập gym 3 buổi tối một tuần", "tập gym 3 buổi tối/tuần"])("%s is an open repeat of evenings", (text) => {
    expect(items(text)).toMatchObject([{ title: "Tập gym", rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR", windows: ["NIGHT"] }]);
  });
  it.each(["study math 3 sessions next week", "study math three sessions next week"])("%s", (text) => {
    expect(items(text)).toMatchObject([{ title: "Study math", rrule: expect.stringMatching(WEEK) }]);
  });
  it("study math 3 evenings next week", () => {
    expect(items("study math 3 evenings next week")).toMatchObject([{ title: "Study math", rrule: expect.stringMatching(WEEK), windows: ["NIGHT"] }]);
  });
});

describe("n sessions of one task", () => {
  it.each<[string, object]>([
    ["học toán 3 buổi tối", { durationMinutes: 270, sittingMinutes: 90, windows: ["NIGHT"] }],
    ["học toán ba buổi tối", { durationMinutes: 270, sittingMinutes: 90, windows: ["NIGHT"] }],
    ["học toán 2 buổi sáng mai", { durationMinutes: 180, sittingMinutes: 90, windows: ["MORNING"], notBefore: "2026-12-24 00:00" }],
    ["học toán 2 buổi cuối tuần", { durationMinutes: 180, sittingMinutes: 90, notBefore: "2026-12-26 00:00", deadline: "2026-12-27 23:59" }],
    ["học toán 2 buổi cuối tuần sau", { durationMinutes: 180, sittingMinutes: 90, notBefore: "2027-01-02 00:00", deadline: "2027-01-03 23:59" }],
    ["học toán 3 buổi tối trước t2", { durationMinutes: 270, sittingMinutes: 90, windows: ["NIGHT"], deadline: "2026-12-28 23:59" }],
    ["học toán 6 tiếng chia 3 buổi trước t2", { durationMinutes: 360, sittingMinutes: 120 }],
    ["học toán 6 tiếng chia thành 3 buổi trước t2", { durationMinutes: 360, sittingMinutes: 120 }],
    ["học toán 6 tiếng chia đều ra 3 buổi trước t2", { durationMinutes: 360, sittingMinutes: 120 }],
    ["học toán 3 buổi, mỗi buổi 2 tiếng, trước t2", { durationMinutes: 360, sittingMinutes: 120 }],
  ])("%s", (text, want) => {
    const got = items(text);
    expect(got).toMatchObject([{ title: "Học toán", ...want }]);
    expect(got[0].rrule).toBeUndefined();
  });
  it("chạy bộ 2 buổi cuối tuần is this weekend, not every week", () => {
    expect(items("chạy bộ 2 buổi cuối tuần")).toMatchObject([{ title: "Chạy bộ", durationMinutes: 60, sittingMinutes: 30, notBefore: "2026-12-26 00:00", deadline: "2026-12-27 23:59" }]);
    expect(items("chạy bộ 2 buổi cuối tuần")[0].rrule).toBeUndefined();
  });
});

describe("a count beside named days is shared by them", () => {
  it.each<[string, number[]]>([
    ["học toán 2 buổi t3 t5 tuần sau", [90, 90]],
    ["học toán 2 buổi t7 và cn", [90, 90]],
    ["học toán 4 buổi t7 và cn", [180, 180]],
    ["học toán 3 buổi t7 và cn", [180, 90]],
    ["học toán 3 buổi chiều t2 t4 t6", [90, 90, 90]],
    ["học toán 3 buổi tuần này", [90, 90, 90]],
    ["học toán 3 buổi tối tuần này", [90, 90, 90]],
    ["học toán 3 buổi 90 phút tuần này", [90, 90, 90]],
  ])("%s", (text, want) => {
    const got = items(text);
    expect(got.map((x) => x.durationMinutes)).toEqual(want);
    expect(new Set(got.map((x) => x.title))).toEqual(new Set(["Học toán"]));
  });
  it.each([["study math 2 sessions this weekend", "Study math"], ["2 sessions of math this weekend", "Math"]])("%s", (text, title) => {
    expect(items(text)).toMatchObject([{ title, durationMinutes: 180, sittingMinutes: 90, notBefore: "2026-12-26 00:00", deadline: "2026-12-27 23:59" }]);
  });
  it("evenings of this week stay evenings", () => {
    for (const x of items("học toán 3 buổi tối tuần này")) expect(x.windows).toEqual(["NIGHT"]);
  });
});

it.each<[string, number]>([["đi học buổi 3 tối nay", 60], ["học toán buổi tối", 60], ["học toán 1 buổi tối nay", 90]])("%s is one session", (text, durationMinutes) => {
  expect(items(text)).toMatchObject([{ durationMinutes, windows: ["NIGHT"] }]);
});

// A number that is a label, a weekday or a clock.
it.each<[string, object]>([
  ["làm bài 3 buổi tối mai", { title: expect.stringMatching(/^Làm bài/), durationMinutes: 120, notBefore: "2026-12-24 00:00" }],
  ["đọc chương 3 buổi tối mai", { title: expect.stringMatching(/^Đọc chương/), durationMinutes: 60, notBefore: "2026-12-24 00:00" }],
  ["thứ 3 buổi tối học toán", { title: "Học toán", notBefore: "2026-12-29 00:00" }],
  ["học toán t3 buổi tối", { title: "Học toán", notBefore: "2026-12-29 00:00" }],
  ["học toán thứ ba buổi tối", { title: "Học toán", notBefore: "2026-12-29 00:00" }],
])("%s is one session", (text, want) => {
  expect(items(text)).toMatchObject([{ ...want, windows: ["NIGHT"] }]);
});
it("a clock with no h, and the next three, are no evenings to count", () => {
  expect(items("học toán lúc 8 buổi tối mai")).toMatchObject([{ durationMinutes: 60, windows: ["NIGHT"] }]);
  expect(items("học toán 3 buổi tới")[0].windows).toBeUndefined();
});

describe("a count for each part", () => {
  const byPart = (text: string) => items(text).map((x) => [x.title, x.windows?.join(), x.rrule ? +/COUNT=(\d+)/.exec(x.rrule)![1] * x.durationMinutes! : x.durationMinutes]).sort();
  it.each(["học toán 2 buổi sáng 1 buổi tối tuần sau", "học toán 2 buổi sáng và 1 buổi tối tuần sau", "học toán 2 buổi sáng, 1 buổi tối tuần sau", "tuần sau học toán 2 buổi sáng, 1 buổi tối", "hoc toan 2 buoi sang 1 buoi toi tuan sau"])("%s", (text) => {
    expect(byPart(text)).toEqual([[expect.stringMatching(/^h[oọ]c to[aá]n$/i), "MORNING", 180], [expect.stringMatching(/^h[oọ]c to[aá]n$/i), "NIGHT", 90]]);
  });
  it("shares what is said after them", () => {
    expect(byPart("học toán 1 buổi sáng 2 buổi tối tuần sau, mỗi buổi 45 phút")).toEqual([["Học toán", "MORNING", 45], ["Học toán", "NIGHT", 90]]);
    expect(byPart("học toán 2 buổi sáng 1 buổi tối trước t2")).toEqual([["Học toán", "MORNING", 180], ["Học toán", "NIGHT", 90]]);
  });
});

describe("n sessions a day", () => {
  it.each<[string, string[]]>([
    ["học toán mỗi ngày 2 buổi", ["MORNING", "NIGHT"]],
    ["học toán ngày 2 buổi", ["MORNING", "NIGHT"]],
    ["học toán 2 buổi mỗi ngày", ["MORNING", "NIGHT"]],
    ["học toán 2 buổi/ngày", ["MORNING", "NIGHT"]],
    ["mỗi ngày học toán 2 buổi", ["MORNING", "NIGHT"]],
    ["học toán mỗi ngày ba buổi", ["MORNING", "AFTERNOON", "NIGHT"]],
    ["study math 2 sessions a day", ["MORNING", "NIGHT"]],
  ])("%s", (text, want) => {
    const got = items(text);
    expect(got.map((x) => x.windows?.join()).sort()).toEqual([...want].sort());
    for (const x of got) expect(x).toMatchObject({ title: expect.stringMatching(/^(?:Học toán|Study math)$/), rrule: "FREQ=DAILY", durationMinutes: 60 });
  });
  it.each(["học toán 1 buổi mỗi ngày", "học toán mỗi ngày 1 buổi", "mỗi ngày học toán 1 buổi"])("%s does not end", (text) => {
    expect(items(text)).toMatchObject([{ title: "Học toán", rrule: "FREQ=DAILY" }]);
  });
  it("keeps its span", () => {
    expect(items("học toán mỗi ngày 2 buổi trong 2 tuần").map((x) => [x.windows, x.rrule])).toEqual([[["MORNING"], "FREQ=DAILY;COUNT=14"], [["NIGHT"], "FREQ=DAILY;COUNT=14"]]);
  });
});

it("mỗi ngày 2 buổi trước t6 is a morning and an evening each day to Friday", () => {
  expect(items("học toán mỗi ngày 2 buổi trước t6").map((x) => `${x.deadline!.slice(8, 10)} ${x.windows}`)).toEqual(["23 MORNING", "23 NIGHT", "24 MORNING", "24 NIGHT", "25 MORNING", "25 NIGHT"]);
});
it("mỗi ngày 2 buổi đến t6 stops there", () => {
  expect(items("học toán mỗi ngày 2 buổi đến t6").map((x) => [x.windows, x.rrule])).toEqual([[["MORNING"], "FREQ=DAILY;UNTIL=20261225T235959"], [["NIGHT"], "FREQ=DAILY;UNTIL=20261225T235959"]]);
});

describe("vài buổi is three", () => {
  it.each(["học toán vài buổi tuần sau", "học toán một vài buổi tuần sau", "hoc toan vai buoi tuan sau", "học toán mấy buổi tối tuần sau", "học toán vài buổi tối tuần sau"])("%s", (text) => {
    expect(items(text)).toMatchObject([{ title: expect.stringMatching(/^h[oọ]c to[aá]n$/i), rrule: expect.stringMatching(WEEK) }]);
  });
  it("in English", () => {
    expect(items("study math a few sessions next week")).toMatchObject([{ title: "Study math", rrule: expect.stringMatching(WEEK) }]);
    expect(items("study math a couple of sessions next week")).toMatchObject([{ title: "Study math", rrule: "FREQ=WEEKLY;BYDAY=MO,TH;COUNT=2" }]);
  });
});

it.each(["học hóa 2 buổi t5 t7", "học hóa 2 buổi thứ 5 thứ 7", "học hóa 2 buổi t5, t7"])("%s is one session on each day", (text) => {
  expect(items(text).map((x) => [x.title.toLowerCase(), x.durationMinutes, x.deadline?.slice(0, 10), x.rrule])).toEqual([
    ["học hóa", 90, "2026-12-24", undefined], ["học hóa", 90, "2026-12-26", undefined],
  ]);
});
it("more sessions than days are shared out", () => {
  expect(items("học hóa 4 buổi thứ 5 thứ 7").map((x) => [x.title, x.durationMinutes, x.sittingMinutes])).toEqual([["Học hóa", 180, 90], ["Học hóa", 180, 90]]);
});

it.each<[string, string, number, number]>([
  ["yoga 4 buổi", "Yoga", 120, 30],
  ["bơi 3 buổi 45 phút", "Bơi", 135, 45],
  ["học piano 5 buổi", "Học piano", 300, 60],
  ["luyện tiếng nhật 3 buổi 1 tiếng", "Luyện tiếng nhật", 180, 60],
  ["thiền 12 buổi trong tháng này", "Thiền", 360, 30],
])("%s is exactly that many sessions", (text, title, durationMinutes, sittingMinutes) => {
  const got = items(text);
  expect(got).toMatchObject([{ title, durationMinutes, sittingMinutes }]);
  expect(got).toHaveLength(1);
  expect(got[0].rrule).toBeUndefined();
});
it.each(["yoga 3 buổi một tuần", "3 buổi yoga một tuần", "yoga 3 lần/tuần"])("%s is a rate, so a repeat", (text) => {
  expect(items(text)[0].rrule).toMatch(/^FREQ=WEEKLY/);
});
