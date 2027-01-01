import { expect, it } from "vitest";
import { prepSize } from "./sizing";
import { prepTitles } from "./titles";

const size = (title: string) => prepSize({ kind: "ASSIGNMENT", title });

it.each([
  "Điểm danh tuần 3", "DIEM DANH TUAN 3", "Weekly attendance", "Khảo sát ý kiến sinh viên", "Course survey", "Xác nhận tham gia",
  "Đăng ký đề tài đồ án", "Sign up for a seminar slot", "Hoàn thành link drive của tổ", "Nộp form thực tập", "Submit your group link", "Link nhóm Zalo",
])("a chore on the LMS is one half hour near its due date: %s", (title) => {
  expect(size(title)).toEqual({ workMinutes: 30, maxSit: 30, startDays: 3 });
});

it.each(["Quiz chương 4", "Bài kiểm tra số 1", "Online test week 6"])("a quiz on the LMS is an hour: %s", (title) => {
  expect(size(title)).toMatchObject({ workMinutes: 60, maxSit: 60 });
});

it.each([
  "Bài tập tuần 4", "BTVN chương 2", "Homework 3", "Lab 5", "Assignment 1", "Bài tập trắc nghiệm chương 2",
  "Bài tập: khảo sát và vẽ đồ thị hàm số", "Bài tập linked list", "Bài tập: kiểm tra form đăng nhập",
])("weekly homework is 90 minutes, as a typed one is: %s", (title) => {
  expect(size(title)).toMatchObject({ workMinutes: 90, maxSit: 90 });
});

it.each([
  "Bài tập lớn", "BTL mạng máy tính", "Đồ án cuối kỳ", "TIEU LUAN", "Final project", "Nộp link báo cáo đồ án",
  "Bài tập lớn: hệ thống điểm danh", "Đồ án: website đăng ký học phần",
])("a big assignment is at least a report: %s", (title) => {
  expect(size(title)).toEqual({ workMinutes: 540, maxSit: 120, startDays: 21 });
});

it("a report keeps its size, and an exam is not read as a chore", () => {
  expect(size("Báo cáo thực tập")).toEqual({ workMinutes: 540, maxSit: 120, startDays: 21 });
  expect(prepSize({ kind: "EXAM", title: "Quiz điểm danh" })).toMatchObject({ workMinutes: 360, maxSit: 90 });
});

it("a chore's one sitting carries its own title", () => {
  expect(prepTitles("VI_VN", { kind: "ASSIGNMENT", title: "Điểm danh tuần 3" }, 1)).toEqual(["Điểm danh tuần 3"]);
});

it("sittings planned after some are done take the later stages", () => {
  const report = { kind: "ASSIGNMENT" as const, title: "Báo cáo nhóm" };
  expect(prepTitles("VI_VN", report, 2, 2)).toEqual(["Viết Báo cáo nhóm", "Hoàn thiện Báo cáo nhóm"]);
  expect(prepTitles("VI_VN", report, 1, 4)).toEqual(["Hoàn thiện Báo cáo nhóm"]); // not a speedrun: the work was begun
});

const quizPrep = (title: string) => prepSize({ kind: "EXAM", title, externalKey: "lms:quiz:7" }).workMinutes;

it.each(["Quiz tuần 3", "Kiểm tra thường xuyên 2", "Weekly test"])("an LMS quiz that names no real exam is an hour: %s", (title) => {
  expect(quizPrep(title)).toBe(60);
});

it.each(["Kiểm tra giữa kỳ", "THI CUOI KI", "Thi kết thúc học phần", "Midterm quiz", "Mid-term test", "Final exam"])("an LMS quiz named as a real exam keeps the exam size: %s", (title) => {
  expect(quizPrep(title)).toBe(360);
});
