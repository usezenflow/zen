import { describe, expect, it } from "vitest";

import { seriesNextDays } from "./steward";

describe("seriesNextDays", () => {
  const twiceAWeek = ["2026-12-01", "2026-12-03", "2026-12-08", "2026-12-10"];

  it("continues the Tuesday and Thursday pattern after the last day", () => {
    expect(seriesNextDays(twiceAWeek, 3)).toEqual([
      "2026-12-15",
      "2026-12-17",
      "2026-12-22",
    ]);
  });

  it("leaves out a single moved sitting on another weekday", () => {
    expect(seriesNextDays([...twiceAWeek, "2026-12-12"], 3)).toEqual([
      "2026-12-15",
      "2026-12-17",
      "2026-12-22",
    ]);
  });

  it("keeps both weekdays of a series that has not repeated them evenly yet", () => {
    expect(
      seriesNextDays(["2026-12-07", "2026-12-10", "2026-12-14"], 2),
    ).toEqual(["2026-12-17", "2026-12-21"]);
  });

  it("returns nothing for an empty series or a count of zero", () => {
    expect(seriesNextDays([], 3)).toEqual([]);
    expect(seriesNextDays(twiceAWeek, 0)).toEqual([]);
  });
});
