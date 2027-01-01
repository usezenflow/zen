// Each keyword row the old workload rules gave a length to, for a plan and an assignment with no class word: the length before the one table.
import { describe, expect, it } from "vitest";
import { readFull } from "./adapt";
import { defaultMinutes } from "./size";

/** Title, and the minutes the old workloadMinutes gave it (plan and assignment alike). */
const ROWS: [string, string, number][] = [
  ["thi cuối kỳ", "Ôn cho thi cuối kỳ Giải tích", 1200],
  ["thi giữa kỳ", "Thi giữa kỳ Toán", 600],
  ["vấn đáp", "Vấn đáp môn Triết", 360],
  ["bảo vệ", "Bảo vệ môn Triết", 360],
  ["nhóm", "Họp nhóm bài Mạng", 600],
  ["hành chính (nộp form)", "Nộp form đăng ký môn", 30],
  ["báo cáo", "Báo cáo tuần", 270],
  ["word / bản thảo", "Bản thảo chương mở đầu", 270],
  ["khóa luận", "Khóa luận tốt nghiệp", 1800],
  ["tiểu luận", "Tiểu luận Triết học", 1200],
  ["thực hành", "Thực hành mạng máy tính", 240],
  ["slide", "Làm slide chương 3", 90],
  ["đồ án", "Đồ án mạng", 240],
  ["nộp bài", "Nộp bài", 120],
  ["làm bài tập", "Làm bài tập", 120],
  ["no keyword (assignment default)", "Chuẩn bị gì đó", 270],
];

describe("keyword rows keep the old workload lengths", () => {
  for (const [kw, title, mins] of ROWS) {
    for (const type of ["PLAN", "ASSIGNMENT"] as const) {
      if (type === "PLAN" && kw.startsWith("no keyword")) continue;
      it(`${kw} as ${type}: "${title}" is ${mins} minutes`, () => {
        expect(defaultMinutes(type, title)).toBe(mins);
      });
    }
  }
});

const sized = (title: string) => readFull(title, new Date("2027-01-04T11:00:00+07:00"), "typed").items[0].durationMinutes!;

describe("a heavy noun is heavy only with work on it", () => {
  it.each([
    "kiểm tra số dư", "kiểm tra lại máy in", "xem đề cương chuyên đề", "đi bảo vệ môi trường", "nộp đơn phúc khảo", "nộp ảnh thẻ",
    "mua giấy đóng khóa luận", "gửi khóa luận cho cô", "hỏi lớp trưởng về đồ án", "photo tiểu luận", "lấy đề kiểm tra", "gui bao cao cho co",
    "kiểm tra pin", "kiểm tra đơn hàng", "kiểm tra wifi", "kiểm tra ống nước", "đi kiểm tra đồng hồ nước", "kiểm tra chữ ký", "kiểm tra hồ sơ xin việc",
  ])("%s is an errand", (title) => {
    expect(sized(title)).toBeGreaterThanOrEqual(30);
    expect(sized(title)).toBeLessThanOrEqual(60);
  });
  it.each<[string, number]>([
    ["viết khóa luận", 6000], ["hoàn thành tiểu luận sử", 1200], ["nộp đồ án mạng", 1800], ["ôn kiểm tra giữa kỳ hóa", 360],
    ["làm bài kiểm tra", 90], ["làm bài tập lớn", 600], ["nộp btl mạng", 600],
    ["kiểm tra chương 3", 120], ["kiểm tra miệng sử", 120], ["ôn kiểm tra chương 3", 120],
  ])("%s keeps the size of the work", (title, min) => {
    expect(sized(title)).toBe(min);
  });
  it("a midterm stays a midterm, and a test on a day is an exam whatever it is called", () => {
    for (const title of ["kiểm tra giữa kỳ hóa", "kiểm tra giữa kì hóa", "kiểm tra học kỳ hóa", "kiểm tra học kì môn hóa"]) expect(defaultMinutes("PLAN", title)).toBe(600);
    expect(readFull("kiểm tra hóa 20/1", new Date("2027-01-04T11:00:00+07:00"), "typed").items[0].type).toBe("EXAM");
  });
});
