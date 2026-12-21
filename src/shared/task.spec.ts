import { describe, expect, it } from "vitest";
import { allowedRanges, completionOpensAt, isFlexible, prepDue } from "./task";

describe("isFlexible", () => {
  it("treats every TASK as flexible", () => {
    expect(isFlexible({ type: "TASK" })).toBe(true);
  });

  it("treats every ASSIGNMENT as flexible", () => {
    expect(isFlexible({ type: "ASSIGNMENT" })).toBe(true);
  });

  it("keeps EXAM, LECTURE and DND fixed", () => {
    expect(isFlexible({ type: "EXAM" })).toBe(false);
    expect(isFlexible({ type: "LECTURE" })).toBe(false);
    expect(isFlexible({ type: "DND" })).toBe(false);
  });
});

describe("allowedRanges", () => {
  it("merges parts that touch", () => {
    expect(allowedRanges(["MORNING", "NOON"], [])).toEqual([[360, 780]]);
  });

  it("keeps parts that are apart", () => {
    expect(allowedRanges(["MORNING", "NIGHT"], [])).toEqual([
      [360, 660],
      [1080, 1320],
    ]);
  });

  it("merges parts that overlap at 06:00", () => {
    expect(allowedRanges(["EARLY_MORNING", "MORNING"], [])).toEqual([[0, 660]]);
  });

  it("joins a part with a clock range", () => {
    expect(
      allowedRanges(["MORNING"], [{ from: "19:00", to: "21:00" }]),
    ).toEqual([
      [360, 660],
      [1140, 1260],
    ]);
  });

  it("is empty for no parts and no clocks", () => {
    expect(allowedRanges([], [])).toEqual([]);
  });
});

describe("completionOpensAt", () => {
  it("opens 30% of the length after the start", () => {
    expect(completionOpensAt(0, 60)).toBe(18 * 60_000);
  });

  it("rounds the offset up to a whole minute", () => {
    expect(completionOpensAt(0, 45)).toBe(14 * 60_000);
    expect(completionOpensAt(1_000, 30)).toBe(1_000 + 9 * 60_000);
  });
});

describe("prepDue", () => {
  const NOW = new Date("2026-10-17T02:00:00.000Z");
  const inHours = (h: number) => new Date(NOW.getTime() + h * 3_600_000);

  it("is 12 hours before an exam a day or more away", () => {
    expect(prepDue(inHours(25), NOW)).toEqual(inHours(13));
    expect(prepDue(inHours(24), NOW)).toEqual(inHours(12));
  });

  it("is 2 hours before an exam under a day away", () => {
    expect(prepDue(inHours(23), NOW)).toEqual(inHours(21));
  });
});
