import { expect, it } from "vitest";
import { read } from "./reader";

const ref = { y: 2026, m: 12, d: 23, h: 19, mi: 4 }; // Wednesday
it.each<[string, string, string, string?]>([
  ["Cho công việc chạy bộ vào 6:00 đến 6:30 mỗi ngày vòng hai tuần tiếp theo", "Chạy bộ", "FREQ=DAILY;COUNT=14", "2026-12-24 06:00"],
  ["Lên lịch cho công việc chạy bộ hằng ngày 6h đến 6h30 trong vòng hai tuần tiếp theo", "Chạy bộ", "FREQ=DAILY;COUNT=14", "2026-12-24 06:00"],
  ["chạy bộ hằng ngày lúc 6h đến 6h30 trong hai tuần", "Chạy bộ", "FREQ=DAILY;COUNT=14", "2026-12-24 06:00"],
  ["chạy bộ mỗi ngày 6h đến 6h30, trong 2 tuần", "Chạy bộ", "FREQ=DAILY;COUNT=14", "2026-12-24 06:00"],
  ["chạy bộ mỗi ngày 6h đến 6h30, chỉ lặp lại 2 tuần thôi", "Chạy bộ", "FREQ=DAILY;COUNT=14", "2026-12-24 06:00"],
  ["chạy bộ mỗi ngày 6h đến 6h30 đến cuối tuần sau", "Chạy bộ", "FREQ=DAILY;UNTIL=20270103T235959", "2026-12-24 06:00"],
  ["chạy bộ mỗi ngày 6h đến 6h30, kết thúc vào cuối tuần sau", "Chạy bộ", "FREQ=DAILY;UNTIL=20270103T235959", "2026-12-24 06:00"],
  ["chạy bộ hằng ngày đến hết tuần sau", "Chạy bộ", "FREQ=DAILY;UNTIL=20270103T235959"],
  ["học tiếng anh mỗi t2 t4 trong 3 tuần", "Học tiếng anh", "FREQ=WEEKLY;BYDAY=MO,WE;COUNT=6"],
  ["run every day for 2 weeks", "Run", "FREQ=DAILY;COUNT=14"],
  ["run daily until end of next week", "Run", "FREQ=DAILY;UNTIL=20270103T235959"],
])("%s", (text, title, rrule, startsAt) => {
  const { items } = read(text, { ref, source: "typed" });
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({ title, rrule, ...(startsAt && { startsAt }) });
});

it("gives a one-off the length as its deadline, and shows the words it read", () => {
  const text = "làm đồ án trong vòng hai tuần tiếp theo", res = read(text, { ref, source: "typed" });
  expect(res.items[0]).toMatchObject({ title: "Làm đồ án", deadline: "2027-01-06 23:59" });
  expect(res.mentions.map((m) => text.slice(m.start, m.end))).toContain("trong vòng hai tuần tiếp theo");
});

it("ends only the repeat the words follow", () => {
  const { items } = read("chạy bộ mỗi ngày 6h trong 2 tuần, họp nhóm thứ 6 lúc 9h", { ref, source: "typed" });
  expect(items.find((i) => i.title === "Chạy bộ")?.rrule).toBe("FREQ=DAILY;COUNT=14");
  expect(items.find((i) => i.title !== "Chạy bộ")?.rrule).toBeUndefined();
});

it.each([["thêm việc nhà tối mai", "Việc nhà"], ["thêm công việc nộp báo cáo thứ 6", "Nộp báo cáo"], ["tìm việc làm thêm", "Tìm việc làm thêm"]])("%s", (text, title) =>
  expect(read(text, { ref, source: "typed" }).items[0].title).toBe(title));

const one = (text: string) => read(text, { ref, source: "typed" }).items;

it.each(["yoga", "học piano", "đọc truyện", "thiền", "bơi tối", "luyện toeic", "đọc sách vật lý"])("%s, with no repeat said, is one session", (text) => {
  const got = one(text);
  expect(got).toHaveLength(1);
  expect(got[0].rrule).toBeUndefined();
  expect(got[0].deadline).toBeUndefined();
});

it.each(["yoga mỗi tối", "yoga hàng ngày", "đọc truyện trước khi ngủ", "yoga 2 lần/tuần", "học piano trong tháng sau", "yoga tới 20/3", "luyện toeic trong năm nay"])("%s says a repeat", (text) => {
  expect(one(text)[0].rrule).toMatch(/^FREQ=/);
});
