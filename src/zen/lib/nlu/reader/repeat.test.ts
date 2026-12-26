import { describe, expect, it } from "vitest";
import { moveDayOf, repeatDaysOf, repeatEnd } from "./repeat";

const ref = { y: 2026, m: 12, d: 23, h: 19, mi: 4 }; // Wednesday
const cut = (raw: string, e?: { start: number; end: number }) => (e ? (raw.slice(0, e.start) + " " + raw.slice(e.end)).replace(/\s+/g, " ").trim() : raw);
const w = (n: number, from = "start", unit = "week") => ({ span: { n, unit, from } });

describe("repeatEnd", () => {
  it.each<[string, object, string]>([
    ["chạy bộ mỗi ngày vòng hai tuần tiếp theo", w(2, "now"), "chạy bộ mỗi ngày"],
    ["chạy bộ mỗi ngày trong vòng 2 tuần", w(2), "chạy bộ mỗi ngày"],
    ["chạy bộ mỗi ngày, trong 2 tuần tới", w(2, "now"), "chạy bộ mỗi ngày"],
    ["Chỉ lặp lại 2 tuần thôi", w(2), ""],
    ["thêm 2 tuần nữa", w(2, "last"), ""],
    ["kéo dài thêm 1 tháng", w(1, "last", "month"), ""],
    ["lặp nửa tháng", w(15, "start", "day"), ""],
    ["run daily for two weeks", w(2), "run daily"],
    ["only repeat for 3 weeks", w(3), ""],
    ["for the next 2 weeks", w(2, "now"), ""],
    ["đến cuối tuần sau", { until: "2027-01-03" }, ""],
    ["chạy bộ hằng ngày tới hết tuần sau 6h", { until: "2027-01-03" }, "chạy bộ hằng ngày 6h"],
    ["hết tuần sau", { until: "2027-01-03" }, ""],
    ["kết thúc vào cuối tuần sau", { until: "2027-01-03" }, ""],
    ["lặp lại đến thứ 6 tuần sau", { until: "2027-01-01" }, ""],
    ["đến hết tuần này", { until: "2026-12-27" }, ""],
    ["đến hết tháng", { until: "2026-12-31" }, ""],
    ["đến cuối tháng sau", { until: "2027-01-31" }, ""],
    ["đến hết tháng 2", { until: "2027-02-28" }, ""],
    ["đến ngày 10", { until: "2027-01-10" }, ""],
    ["đến 10/1", { until: "2027-01-10" }, ""],
    ["dừng sau tuần này", { until: "2026-12-27" }, ""],
    ["until end of next week", { until: "2027-01-03" }, ""],
    ["until the end of the month", { until: "2026-12-31" }, ""],
    ["ends on 10/1", { until: "2027-01-10" }, ""],
    ["until Friday", { until: "2026-12-25" }, ""],
  ])("%s", (raw, want, rest) => {
    const got = repeatEnd(raw, ref);
    expect(got).toMatchObject(want);
    expect(cut(raw, got)).toBe(rest);
  });
  it.each(["dời đến 25/12", "chuyển sang đến thứ 6", "t3 đến t7 tuần sau", "từ 3/1 đến 20/1", "tối thứ 6", "đúng thứ 6", "mỗi 2 tuần", "2 tuần 1 lần", "3 buổi trong 4 tuần", "sau 2 tuần", "2 tuần nữa", "lùi 2 tuần", "6h đến 8h", "tuần sau", "cuối tuần sau", "đến 31/2", "10 ngày", "thêm 15 phút"])("%s is no end", (raw) =>
    expect(repeatEnd(raw, ref)).toBeUndefined());
  it("takes a bare length only when asked", () => {
    expect(repeatEnd("2 tuần", ref)).toBeUndefined();
    expect(repeatEnd("2 tuần", ref, true)).toMatchObject(w(2));
  });
});

describe("repeatDaysOf", () => {
  it.each<[string, object]>([
    ["mỗi ngày", { byday: [0, 1, 2, 3, 4, 5, 6] }],
    ["t2 t4 t6", { byday: [1, 3, 5] }],
    ["chỉ thứ 2, 4 và 6", { byday: [1, 3, 5] }],
    ["mỗi thứ 3 và chủ nhật", { byday: [2, 0] }],
    ["Mon and Thu", { byday: [1, 4] }],
    ["only Mondays", { byday: [1] }],
    ["chỉ ngày thường", { byday: [1, 2, 3, 4, 5] }],
    ["t2 đến t6", { byday: [1, 2, 3, 4, 5] }],
    ["chỉ cuối tuần", { byday: [6, 0] }],
    ["3 buổi một tuần", { byday: [1, 3, 5] }],
    ["trừ chủ nhật", { drop: [0] }],
    ["bỏ thứ 7 và chủ nhật", { drop: [6, 0] }],
    ["except weekends", { drop: [6, 0] }],
    ["thêm thứ 7", { add: [6] }],
    ["nghỉ 25/12", { skip: ["2026-12-25"] }],
    ["bỏ thứ 6 tuần này", { skip: ["2026-12-25"] }],
    ["nghỉ ngày mai", { skip: ["2026-12-24"] }],
    ["nghỉ tuần sau", { skip: ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"] }],
  ])("%s", (raw, want) => expect(repeatDaysOf(raw, ref)).toMatchObject(want));
  it.each(["thứ 6", "tối thứ 4 hoặc thứ 5", "evening Wed or Thu", "between Tue and Sat next week", "t3 đến t7 tuần sau", "T7 9:00-11:00", "cuối tuần sau", "3 buổi", "thêm 15 phút"])("%s is no weekday set", (raw) =>
    expect(repeatDaysOf(raw, ref)).toBeUndefined());
});

describe("repeat words of a series", () => {
  it.each<[string, object]>([
    ["1 tuần 2 buổi", { byday: [1, 4] }],
    ["2 tuần 1 lần", { every: { n: 2, unit: "week" } }],
    ["cách tuần", { every: { n: 2, unit: "week" } }],
    ["every other week", { every: { n: 2, unit: "week" } }],
    ["cách ngày", { every: { n: 2, unit: "day" } }],
    ["2 ngày 1 lần", { every: { n: 2, unit: "day" } }],
    ["hàng tuần", { every: { n: 1, unit: "week" } }],
    ["weekly", { every: { n: 1, unit: "week" } }],
    ["lặp lại hàng tuần", { every: { n: 1, unit: "week" } }],
    ["mỗi tối", { every: { n: 1, unit: "day" } }],
    ["mỗi ngày", { byday: [0, 1, 2, 3, 4, 5, 6], every: { n: 1, unit: "day" } }],
    ["t2 t4 t6 20h", { byday: [1, 3, 5] }],
    ["t2 t4 t6 7pm", { byday: [1, 3, 5] }],
    ["thứ 2, 4 và 6 lúc 20h", { byday: [1, 3, 5] }],
    ["nghỉ tết", { skip: ["2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09", "2027-02-10"] }],
    ["nghỉ tối nay", { skip: ["2026-12-23"] }],
    ["tất cả tuần sau", {}],
  ])("%s", (raw, want) => expect(repeatDaysOf(raw, ref)).toMatchObject(want));
  it.each(["t2 t4 t6 23/11", "t2 23/11", "tất cả tuần sau", "gia hạn 2 ngày"])("%s is no weekday set", (raw) =>
    expect(repeatDaysOf(raw, ref)?.byday).toBeUndefined());
  it("reads a two-weekday list in full when a date follows", () => {
    expect(repeatDaysOf("t2 t4 t6 23/11", ref)).toBeUndefined();
  });
  it("gives a length said with 'nữa' or 'more' from the last sitting when there are sittings", () => {
    expect(repeatEnd("2 tuần nữa", ref, true, true)).toMatchObject(w(2, "last"));
    expect(repeatEnd("2 more weeks", ref, true, true)).toMatchObject(w(2, "last"));
    expect(repeatEnd("2 tuần nữa", ref, true)).toBeUndefined();
  });
  it("moves a weekday", () => {
    expect(moveDayOf("đổi t4 sang t5")).toMatchObject({ from: 3, to: 4 });
    expect(moveDayOf("move wed to thu")).toMatchObject({ from: 3, to: 4 });
    expect(moveDayOf("dời t4 này sang t5")).toBeUndefined();
  });
});
