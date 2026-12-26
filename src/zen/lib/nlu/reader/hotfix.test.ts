// Everyday lines that once read wrong: a wrong day, clock or length, or a title with a cue word left in it.
import { expect, it } from "vitest";
import { read } from "./reader";

const ref = { y: 2026, m: 12, d: 23, h: 10, mi: 0 }; // Wednesday
const items = (text: string) => read(text, { ref, source: "typed" }).items;

it.each<[string, object]>([
  // finishing work by a day blocks no days
  ["từ giờ đến thứ 6 học xong chương 4", { type: "PLAN", title: "Học xong chương 4", deadline: "2026-12-25 23:59" }],
  ["từ hôm nay đến thứ 6 đọc xong sách", { type: "PLAN", title: "Đọc xong sách", rrule: "FREQ=DAILY;UNTIL=20261225" }],
  ["từ thứ 5 đến thứ 7 học chương 4", { type: "PLAN", notBefore: "2026-12-24 00:00", deadline: "2026-12-26 23:59" }],
  // a reminder is no length, title or task
  ["họp nhóm 3h chiều mai nhắc trước 1 tiếng", { title: "Họp nhóm", startsAt: "2026-12-24 15:00", reminderMinutes: [60], inferred: ["durationMinutes"] }],
  ["họp nhóm 3h chiều mai, nhắc tôi trước 30 phút và 10 phút", { title: "Họp nhóm", startsAt: "2026-12-24 15:00", reminderMinutes: [30, 10] }],
  ["nhắc trước 1 ngày họp nhóm 3h chiều mai", { title: "Họp nhóm", startsAt: "2026-12-24 15:00", reminderMinutes: [1440] }],
  ["họp nhóm 2 tiếng 3h chiều mai báo trước 15p", { title: "Họp nhóm", durationMinutes: 120, reminderMinutes: [15] }],
  // a room after a clock
  ["họp nhóm thứ 2 7h30 P.A24.1", { title: "Họp nhóm", startsAt: "2026-12-28 07:30", location: "A24.1", inferred: ["durationMinutes"] }],
  ["họp nhóm thứ 2 7h30 phòng A24.1", { title: "Họp nhóm", startsAt: "2026-12-28 07:30", location: "A24.1" }],
  ["họp ở phòng b101 mai 9h", { title: "Họp", location: "phòng B101" }],
  // "đóng" is no currency
  ["ngày 28 đóng tiền trọ", { title: "Đóng tiền trọ", deadline: "2026-12-28 23:59" }],
  ["ngày 28/12 đóng tiền trọ", { title: "Đóng tiền trọ", deadline: "2026-12-28 23:59" }],
  // times a day are no count of days
  ["uống thuốc 2 lần mỗi ngày", { title: "Uống thuốc", rrule: "FREQ=DAILY" }],
  ["uống thuốc 2 lần 1 ngày", { title: "Uống thuốc", rrule: "FREQ=DAILY" }],
  ["uống thuốc 3 lần/ngày", { title: "Uống thuốc", rrule: "FREQ=DAILY" }],
  // lengths and spans
  ["học 3 tiếng 30 phút chiều nay", { durationMinutes: 210, windows: ["AFTERNOON"] }],
  ["làm slide trong 3 ngày tới", { title: "Làm slide", deadline: "2026-12-26 23:59" }],
  ["3 ngày sau nộp đồ án", { title: "Nộp đồ án", deadline: "2026-12-26 23:59" }],
  ["2 tuần sau nộp đồ án", { title: "Nộp đồ án", deadline: "2027-01-10 23:59" }],
  ["học tiếng anh mỗi tối 2 4 6 lúc 8h", { title: "Học tiếng anh", startsAt: "2026-12-23 20:00", rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR" }],
  ["họp lab mai 14h", { type: "BUSY", title: "Họp lab", startsAt: "2026-12-24 14:00" }],
])("%s", (text, want) => {
  const got = items(text).filter((x) => !x.prep);
  expect(got).toHaveLength(1);
  expect(got[0]).toMatchObject(want);
});

it("still reads what the fixes sit next to", () => {
  expect(items("mua 28.000 đồng rau mai")[0].deadline?.slice(0, 10)).toBe("2026-12-24");
  expect(items("họp 1h30p chiều mai")[0].startsAt).toBe("2026-12-24 13:30");
  expect(items("học bơi 10 buổi thứ 7")[0].rrule ?? "").not.toBe("FREQ=DAILY");
  expect(items("nhắc tôi trước 5h chiều nộp bài")[0].reminderMinutes).toBeUndefined();
  expect(items("đi du lịch từ thứ 5 đến thứ 7")[0].type).toBe("BUSY");
});
