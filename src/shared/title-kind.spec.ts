import { describe, expect, it } from "vitest";

import type { SessionType } from "./task";
import { titleKind, type TitleKind } from "./title-kind";

describe("titleKind", () => {
  it.each<[SessionType, string, TitleKind]>([
    // LECTURE
    ["LECTURE", "Thực hành hóa đại cương", "LAB"],
    ["LECTURE", "Lab 3", "LAB"],
    ["LECTURE", "Thảo luận nhóm kinh tế", "SEMINAR"],
    ["LECTURE", "Seminar AI", "SEMINAR"],
    ["LECTURE", "Tiếng Nhật N3", "LANGUAGE"],
    ["LECTURE", "Ngoại ngữ", "LANGUAGE"],
    ["LECTURE", "Japanese class", "LANGUAGE"],
    ["LECTURE", "Giải tích 1", "MATH"],
    ["LECTURE", "Toán rời rạc", "MATH"],
    ["LECTURE", "Mathematics", "MATH"],
    ["LECTURE", "Lập trình Python", "CODE"],
    ["LECTURE", "Programming basics", "CODE"],
    ["LECTURE", "Vật lý đại cương", "SCIENCE"],
    ["LECTURE", "Hóa học", "SCIENCE"],
    // ASSIGNMENT
    ["ASSIGNMENT", "Báo cáo thực tập", "REPORT"],
    ["ASSIGNMENT", "Tiểu luận kinh tế vi mô", "ESSAY"],
    ["ASSIGNMENT", "Nộp đồ án", "PROJECT"],
    ["ASSIGNMENT", "Luận văn tốt nghiệp", "PROJECT"],
    ["ASSIGNMENT", "Thuyết trình nhóm", "PRESENT"],
    ["ASSIGNMENT", "Gửi slide thuyết trình", "PRESENT"],
    ["ASSIGNMENT", "Quiz tuần 4", "QUIZ"],
    ["ASSIGNMENT", "Kiểm tra nhanh", "QUIZ"],
    // EXAM
    ["EXAM", "Thi giữa kỳ Toán", "MIDTERM"],
    ["EXAM", "Thi cuối kỳ Vật lý", "FINAL"],
    ["EXAM", "Final review", "FINAL"],
    ["EXAM", "Thi vấn đáp Anh văn", "ORAL"],
    ["EXAM", "Oral exam", "ORAL"],
    ["EXAM", "Thi lại Giải tích", "RETAKE"],
    ["EXAM", "Thi lại giữa kỳ", "RETAKE"],
    // DND
    ["DND", "Ngủ", "SLEEP"],
    ["DND", "Ngủ trưa", "SLEEP"],
    ["DND", "Ăn trưa", "MEAL"],
    ["DND", "Bữa ăn tối", "MEAL"],
    ["DND", "Đi xe buýt về nhà", "COMMUTE"],
    ["DND", "Làm thêm ca tối", "WORK"],
    ["DND", "Tập gym", "GYM"],
    ["DND", "Workout", "GYM"],
    ["DND", "Gặp bạn cũ", "MEET"],
    ["DND", "Khám răng", "HEALTH"],
    ["DND", "Doctor appointment", "HEALTH"],
    // TASK
    ["TASK", "Ôn bài 3 tiếng", "STUDY"],
    ["TASK", "Học bài", "STUDY"],
    ["TASK", "Đọc chương 4", "READ"],
    ["TASK", "Viết nhật ký", "WRITE"],
    ["TASK", "Viết kế hoạch tuần", "WRITE"],
    ["TASK", "Nộp bản nháp luận văn", "WRITE"],
    ["TASK", "Mua đồ ăn tuần", "SHOP"],
    ["TASK", "Gọi về nhà", "CALL"],
    ["TASK", "Dọn phòng", "CLEAN"],
    ["TASK", "Dọn dẹp", "CLEAN"],
    ["TASK", "Nấu cơm tối", "COOK"],
    // Home sample rows
    ["TASK", "Chạy bộ buổi sáng", "GYM"],
    ["ASSIGNMENT", "Nộp bài Toán rời rạc", "REPORT"],
    ["EXAM", "Thi Vật lý đại cương", "FINAL"],
    ["TASK", "Ôn giải tích", "STUDY"],
    ["TASK", "Ôn thi Vật lý đại cương", "STUDY"],
    ["TASK", "Ôn Anh văn", "LANGUAGE"],
    ["ASSIGNMENT", "Bài tập lớn Cơ sở dữ liệu", "PROJECT"],
    ["TASK", "Bài tập lớn Cơ sở dữ liệu", "PROJECT"],
  ])("%s %s is %s", (type, title, kind) => {
    expect(titleKind(type, title)).toBe(kind);
  });

  it.each<[SessionType, string, TitleKind | null]>([
    // Type scoping: the same word means a different kind per type
    ["TASK", "Final", null],
    ["LECTURE", "Thi giữa kỳ Toán", "MATH"],
    ["EXAM", "Ngủ", null],
    ["TASK", "Ngủ", null],
    ["EXAM", "Lab", null],
    ["ASSIGNMENT", "Ngủ", null],
    ["DND", "Quiz tuần 4", null],
    ["TASK", "Doctor appointment", null],
    // Word boundaries
    ["DND", "Gymnastics", null],
    ["DND", "Nguyễn Văn A", null],
    ["LECTURE", "Labrador walk", null],
    ["TASK", "Doctor", null],
    ["LECTURE", "Tetris night", null],
    // Negatives: no keyword matches
    ["LECTURE", "Phòng 302", null],
    ["ASSIGNMENT", "Hồ sơ học bổng", null],
    ["EXAM", "Ghi chú thêm", null],
    ["DND", "Việc riêng", null],
    ["TASK", "Chuyến đi Đà Lạt", null],
    // Other types have no title kinds
    ["HOLIDAY", "Tết Nguyên Đán", null],
    ["HOLIDAY", "Thi giữa kỳ Toán", null],
  ])("%s %s is %s", (type, title, kind) => {
    expect(titleKind(type, title)).toBe(kind);
  });
});

describe("titleKind on a prep sitting", () => {
  it("reads assignment kinds on a TASK", () => {
    expect(titleKind("TASK", "Báo cáo thực tập")).toBe("REPORT");
    expect(titleKind("TASK", "Ôn bài báo cáo")).toBe("STUDY");
  });
});
