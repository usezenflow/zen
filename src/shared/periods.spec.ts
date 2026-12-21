import { describe, expect, it } from "vitest";
import { periodsToWallClock } from "./periods";

describe("periodsToWallClock", () => {
  it("spans periods 1 to 4 over 220 minutes from 07:30, the break included", () => {
    expect(periodsToWallClock(1, 4)).toEqual({ startMin: 450, endMin: 670 });
  });

  it("reads 3 periods from 7 as 13:00 to 15:40", () => {
    expect(periodsToWallClock(7, 3)).toEqual({ startMin: 780, endMin: 940 });
  });

  it("maps the lunch periods 5 and 6 to 11:10 to 12:50", () => {
    expect(periodsToWallClock(5, 2)).toEqual({ startMin: 670, endMin: 770 });
  });

  it("is null past period 14 or for no periods", () => {
    expect(periodsToWallClock(15, 1)).toBeNull();
    expect(periodsToWallClock(14, 2)).toBeNull();
    expect(periodsToWallClock(1, 0)).toBeNull();
  });
});
