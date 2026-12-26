// Short forms, and a move with its deadline read as one task.
import { describe, expect, it, vi } from "vitest";
vi.mock("@/zen/lib/store", () => import("../../../../../test/mocks/store"));
import { read } from "./reader";
import { unshort } from "./short";

const ref = { y: 2026, m: 12, d: 24, h: 10, mi: 0 }; // Thursday
const items = (text: string) => read(text, { ref, source: "typed" }).items;

it.each([
  ["t2-6", "t2-t6"],
  ["t246", "t2 t4 t6"],
  ["t2,4,6 19h", "t2 t4 t6 19h"],
  ["t7cn", "t7 cn"],
  ["19h-21", "19h-21h"],
  // a 3- or 4-digit clock on a quarter hour; the numbers that look like one and are lengths stay lengths
  ["930", "9h30"],
  ["0730", "7h30"],
  ["1930", "19h30"],
  ["150", "150p"],
  ["240", "240p"],
  ["100", "100p"],
  ["120", "120p"],
  ["90", "90p"],
  ["26/12-28", "26-28/12"],
  // more than one reading, or no day at all
  ["19-21", "19-21"],
  ["2t", "2t"],
  ["phòng T246", "phòng T246"],
  ["bài 2-6", "bài 2-6"],
])("%s is %s", (short, full) => {
  expect(unshort(short)).toBe(full);
  expect(unshort(full)).toBe(full);
});

describe("in a new line", () => {
  it.each([
    ["học t2-6 19h", "học t2-t6 19h"],
    ["học t2,4,6 19h", "học t2 t4 t6 19h"],
  ])("%s reads as %s", (short, full) => {
    const pick = (text: string) => items(text).map((i) => [i.title, i.startsAt, i.deadline, i.rrule]);
    expect(pick(short)).toEqual(pick(full));
  });
  it("a weekday range said inside it runs into next week", () => {
    const [it0] = items("làm bài t3-t5");
    expect(it0.deadline! > "2026-12-24").toBe(true);
    expect(it0.notBefore === undefined || it0.notBefore <= it0.deadline!).toBe(true);
  });
});

describe("a day to do it and a deadline", () => {
  it("is one task", () => {
    const got = items("làm bài tập chiều mai, hạn 26");
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ days: ["2026-12-25"], windows: ["AFTERNOON"], deadline: "2026-12-26 23:59" });
  });
  it("two tasks stay two", () => {
    expect(items("làm bài tập toán chiều mai, nộp báo cáo lý hạn 26")).toHaveLength(2);
  });
  it("a language is no deadline", () => {
    expect(items("học tiếng Hàn 2 tối mai").every((i) => !i.deadline?.startsWith("2027"))).toBe(true);
  });
});
