import { describe, expect, it } from "vitest";
import { outcomes, split } from "./clash";

const now = 915; // 15:15
const old = { id: "old", due: 975, len: 60 };
const mk = (id: string, due: number, len: number, isNew = false) => ({ id, due, len, isNew });

describe("split", () => {
  it("weights each task by 1/(time left): 50 then 30 minutes", () => {
    expect(split(1266, [mk("a", 1320, 60), mk("b", 1350, 60)])).toEqual([[1266, 1316], [1316, 1346]]);
  });
});

describe("outcomes", () => {
  it("two tasks, new due later: 30 short, the new one runs late", () => {
    const o = outcomes(now, [old, mk("new", 1005, 60, true)]);
    expect(o.short).toBe(30);
    expect(o.cut).not.toBeNull();
    expect(o.late).toEqual({ id: "new", end: 1035 });
  });

  it("new one due sooner: the old task runs late and moves after the new", () => {
    const o = outcomes(now, [mk("new", 975, 60, true), mk("old", 1005, 60)]);
    expect(o.late.id).toBe("old");
    expect(o.plans.late).toEqual([[915, 975], [975, 1035]]);
  });

  it("three tasks: late spans follow deadline order without overlap", () => {
    const o = outcomes(now, [old, mk("b", 1020, 45), mk("new", 1050, 60, true)]);
    expect(o.plans.late).toEqual([[915, 975], [975, 1020], [1020, 1080]]);
    expect(o.plans.par).toHaveLength(3);
  });

  it("split slice under 5 minutes: no split offered", () => {
    const o = outcomes(now, [mk("a", 920, 5), mk("new", 920, 5, true)]);
    expect(o.cut).toBeNull();
    expect(o.plans.split).toBeUndefined();
  });

  it("fixed block over an urgent task: no split, urgent task moves after the block", () => {
    const o = outcomes(now, [old, { ...mk("dnd", 990, 60, true), at: [930, 990] as [number, number] }]);
    expect(o.cut).toBeNull();
    expect(o.plans.split).toBeUndefined();
    expect(o.plans.late[0]).toEqual([990, 1050]);
    expect(o.plans.late[1]).toEqual([930, 990]);
    expect(o.short).toBe(45);
    expect(o.late).toEqual({ id: "old", end: 1050 });
  });
});
