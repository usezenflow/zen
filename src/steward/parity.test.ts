import { expect, it } from "vitest";
import cases from "./fixtures/parity.json";
import { learn, plan, type Learned, type PlanRequest, type PlanResponse, type UpdateRequest } from "./index";

// Recorded from zenflow's Python steward by scripts/steward-parity/gen.py; `learned` is rebuilt from the updates.
type Case = { req: Omit<PlanRequest, "learned">; res: PlanResponse; updates: Omit<UpdateRequest, "learned">[]; b: number[]; aSum: number };
const all = (cases as unknown as Case[]).map((c) => {
  let learned: Learned = { a: [], b: [] };
  for (const u of c.updates) learned = learn({ ...u, learned });
  return { ...c, learned };
});
const norm = (r: PlanResponse) => r.changes.map((c) => ({ ...c, outside: !!c.outside, early: !!c.early }));

it("learns the same A and b as the Python learner", () => {
  for (const c of all) {
    if (!c.updates.length) continue;
    c.learned.b.forEach((v, i) => expect(v).toBeCloseTo(c.b[i], 9));
    expect(c.learned.a.reduce((s, v) => s + v, 0)).toBeCloseTo(c.aSum, 6);
  }
});

it("places every recorded request exactly as the Python steward", () => {
  const off = all.filter((c) => JSON.stringify(norm(plan({ ...c.req, learned: c.learned }))) !== JSON.stringify(norm(c.res)));
  expect(off.map((c) => all.indexOf(c))).toEqual([]);
});
