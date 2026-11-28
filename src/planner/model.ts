import type { Kind, Reason, Rule } from "../lib/types";
import { type Arm, KINDS, D, coldArms, coldParts, fitArms, mapFeat } from "./linucb";
import type { PartName } from "../lib/parts";

export interface Hist { vec: number[]; hour: number; r: number; at: number; miss?: true } // miss: the planner saw a block pass undone, not a move you made
// A guess about you from one drag to another part of the day ("việc học để chiều"): n consistent drags, and whether you settled it (Luôn vậy: rule; Chỉ lần này: off).
export interface Hyp { kind: Kind; part: number; n: number; state: "new" | "rule" | "off"; at: number }
export interface Placed { arm: number; x: number[]; start: number; policy?: string; at?: number; moved?: boolean; why?: Reason[]; alt?: number; explore?: boolean; missCharged?: number /* the missed start already charged: a stale block is not charged twice */ }

// Plain JSON, safe to store as-is.
export interface Model {
  at: number;
  arms: Arm[];
  parts?: Arm[]; // the pooled arms (linucb coldParts): per part of the day, then per kind x part; evidence shared by the hours they cover
  matrix?: number[]; // legacy heuristic cells; no longer read or written
  slip: Record<Kind, { later: number; placed: number }>;
  hist: Hist[];
  kept?: number[]; // when a placement was left where Zen put it (a silent keep): the Sunday keep share counts these, ≤300
  doneHours: { hour: number; at: number; wd?: number }[]; // wd: the weekday (0 = CN) it happened on; absent on older ones
  moved?: { hour: number; at: number; wd?: number; kind?: string }[]; // hours you dragged work to, whether or not the planner had placed it
  left?: { hour: number; at: number; wd?: number }[]; // hours you dragged work away from: the slots not to fill again
  efforts: { vec: number[]; minutes: number; at: number; kind?: Kind; guess?: number }[]; // guess: the length it had when it was only a guess
  afterClass?: number[]; // minutes from a lecture or exam's end to the start of the work you ticked after it (the same day), last 30
  placed: Record<string, Placed>;
  lead?: Partial<Record<Kind, number[]>>; // per kind, the share of a dated task's window left when it was done (last 20)
  prior?: number; // cold-prior version; see upgradePrior
  exploredAt?: number; // the last time a new piece was placed as the explorer: one explorer a day
  mix: number; // legacy A/B share; unused since linucb is the only policy
  rules?: Rule[]; // said by the user; absent on models saved before rules
  partSeen?: Partial<Record<PartName, number[]>>; // minute-of-day of done ticks for tasks whose tods named exactly one part (≤50 each)
  hyps?: Hyp[]; // see Hyp: kept, so a second drag can promote it
  hypNow?: Hyp; // the hypothesis the last drag gave (learn sets it, a fresh learn clears it), for the toast
  surfaced?: { key: string; at: number }[]; // insights said to the user (mine.surface): one new a week, the last 50
  active?: { first: number; last: number; day: number }[]; // per local day (dayStart ms): minute-of-day of the first and last learn() event (≤30 days)
}

export function newModel(now: number): Model {
  const slip = {} as Model["slip"];
  for (const k of KINDS) slip[k] = { later: 0, placed: 0 };
  return {
    at: now, arms: coldArms(), parts: coldParts(), slip,
    hist: [], doneHours: [], moved: [], efforts: [], placed: {}, mix: 1, rules: [], prior: 2,
  };
}

/** Minutes of rest you leave after a lecture or exam before own work starts: the median of 5 or more samples (0 to 60), else 15. */
export function afterBuffer(m: Model): number {
  const xs = m.afterClass ?? [];
  if (xs.length < 5) return 15;
  const s = [...xs].sort((a, b) => a - b);
  return Math.min(60, Math.max(0, s[Math.floor(s.length / 2)]));
}

/** A copy the planner may write into: the arms, slip counts, placed entries and rows it updates are fresh; the rest is copied one level down.
 *  Replaces a JSON round trip of the whole model (~500 KB) on every plan. */
export function cloneModel(m: Model): Model {
  const arm = (a: Arm): Arm => ({ A: a.A.slice(), b: a.b.slice() });
  const rec = <T extends object>(r: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { ...v }]));
  const rows = <T extends object>(xs: T[]): T[] => xs.map((x) => ({ ...x }));
  const nums = <K extends string>(r: Partial<Record<K, number[]>> | undefined) => r && Object.fromEntries(Object.entries(r).map(([k, v]) => [k, (v as number[]).slice()]));
  return {
    ...m,
    arms: m.arms.map(arm), parts: m.parts?.map(arm),
    slip: rec(m.slip), placed: rec(m.placed),
    hist: rows(m.hist), efforts: rows(m.efforts), doneHours: rows(m.doneHours), moved: m.moved && rows(m.moved), left: m.left && rows(m.left),
    hyps: m.hyps && rows(m.hyps), active: m.active && rows(m.active), surfaced: m.surfaced && rows(m.surfaced),
    rules: m.rules && rows(m.rules), kept: m.kept?.slice(), afterClass: m.afterClass?.slice(),
    lead: nums(m.lead), partSeen: nums(m.partSeen),
  } as Model;
}

/** A saved model from an older layout (fewer kinds): arms, slip counts and placed feature rows move onto this one. */
export function migrateModel(m: Model): Model {
  m.arms = fitArms(m.arms);
  m.parts ??= coldParts();
  for (const k of KINDS) m.slip[k] ??= { later: 0, placed: 0 };
  m.moved ??= [];
  m.partSeen ??= {};
  m.active ??= [];
  m.afterClass ??= [];
  m.lead ??= {};
  for (const p of Object.values(m.placed)) {
    if (p.x.length === D) continue;
    const L = p.x.length, k0 = (L % 2 ? L - 13 : L - 6) / 2, x = new Array(D).fill(0); // odd widths carry the weekday columns
    if (Number.isInteger(k0) && k0 >= 0) p.x.forEach((v, i) => { x[mapFeat(i, k0)] = v; });
    p.x = x;
  }
  return m;
}
