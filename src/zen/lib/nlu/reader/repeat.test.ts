import { describe, expect, it } from "vitest";
import { repeatDaysOf, repeatEnd } from "./repeat";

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
