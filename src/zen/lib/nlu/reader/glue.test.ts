// Dictation writes a clock glued ("0800"); with a cue it reads as a time, without one the number stays text.
import { expect, it } from "vitest";
import { itemAction } from "../adapt";
import { read } from "./reader";

const REF = { y: 2026, m: 11, d: 14, h: 6, mi: 0 };
const title = (s: string) => read(s, { ref: REF, source: "voice" }).items.map(itemAction)[0]?.title;

it("a glued clock after a cue or before a part of day is stripped like 08:00", () => {
  for (const s of ["họp nhóm ngày mai lúc 0800", "họp nhóm ngày mai 1430 chiều", "họp nhóm ngày mai từ 0800 đến 0930", "họp nhóm ngày mai lúc 800", "họp nhóm ngày mai lúc 2030", "họp nhóm ngày mai 0800", "họp nhóm ngày mai 0800 đến 0930"])
    expect(title(s), s).toBe(title(s.replace(/\b(\d{1,2})(\d{2})\b/g, "$1:$2")));
  expect(title("họp nhóm ngày mai lúc 0800")).toBe("Họp nhóm");
});

it("numbers without a cue and a leading zero stay text", () => {
  expect(title("họp nhóm phòng 1430")).toContain("1430");
  expect(title("gọi 0912345678")).toContain("0912345678");
});

const first = (s: string) => { const i = read(s, { ref: REF, source: "typed" }).items[0]; return [i.title, i.deadline, i.notBefore, i.startsAt, i.days]; };

it("a date stuck to the time word before it reads as with the space", () => {
  for (const cue of ["trước", "truoc", "hạn", "ngày", "hết", "sau", "từ", "sáng", "chiều", "tối", "đến", "before", "by"])
    for (const date of ["20/11", "3/12", "20-11", "20/11/2026"])
      expect(first(`viết kịch bản ${cue}${date}`), cue + date).toEqual(first(`viết kịch bản ${cue} ${date}`));
});

it("a room or chapter stuck to numbers stays as typed", () => {
  for (const code of ["phòng12/11", "bài12/11", "A12/11"]) expect(first(`dọn ${code}`)[0]).toContain(code);
});

it("a count or length word with a stray space in it reads whole", () => {
  for (const [split, whole] of [["bơi 3 buổi m ột tu ần", "bơi 3 buổi một tuần"], ["viết kịch bản 2 ti ếng", "viết kịch bản 2 tiếng"], ["viết kịch bản 45 ph út", "viết kịch bản 45 phút"], ["viết kịch bản tr ước 20/11", "viết kịch bản trước 20/11"], ["viết kịch bản h ạn 20/11", "viết kịch bản hạn 20/11"]]) {
    const of = (t: string) => { const i = read(t, { ref: REF, source: "typed" }).items[0]; return [i.title, i.durationMinutes, i.deadline, i.rrule, i.days]; };
    expect(of(split), split).toEqual(of(whole));
  }
});
