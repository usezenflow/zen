/** M*: LinUCB over x = [local hour, kind group, pace] with zenflow's v9 settings (`services/bandit/src/linucb.py`) and zen's own cold prior. */
import type { Learned, TaskKind } from "./types";

// Kind group: study is the base; social and personal add 1, cos and sin of the time of day.
const GROUP: Record<TaskKind, number> = { STUDY: 0, EXAM_PREP: 0, WORK: 0, SOCIAL: 1, PERSONAL: 2 };
export const HOURS = 24;
export const DIM = HOURS + 3 * 2 + 1; // hours, two kind groups, pace
export const RIDGE = 1.0;
export const ALPHA = 0.1;
export const LEARNED_W = 2.0;
const SMOOTH_H = 1.0; // an hour shares a reaction with hours d away by exp(-d^2 / 2 w^2)

/** Solves m x = b for a small dense m (Gaussian elimination, partial pivoting). */
export function solve(m: number[][], b: number[]): number[] {
  const n = b.length, a = m.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = c + 1; r < n; r++) {
      const f = a[r][c] / a[c][c];
      if (f) for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = a[r][n];
    for (let k = r + 1; k < n; k++) s -= a[r][k] * x[k];
    x[r] = s / a[r][r];
  }
  return x;
}

export function inverse(m: number[][]): number[][] {
  const n = m.length, cols = m.map((_, j) => solve(m, m.map((_, i) => (i === j ? 1 : 0))));
  return Array.from({ length: n }, (_, i) => cols.map((c) => c[i]));
}

const centre = Array.from({ length: HOURS }, (_, i) => i + 0.5);
export const KERNEL: number[][] = centre.map((ci) => {
  const near = centre.map((cj) => { const g = Math.abs(ci - cj); return Math.exp(-0.5 * (Math.min(g, HOURS - g) / SMOOTH_H) ** 2); });
  const norm = Math.sqrt(near.reduce((s, v) => s + v * v, 0));
  return near.map((v) => v / norm); // unit rows
});

// Cold value of each local hour: day 08:00-21:59 high, meals 11:00-12:59 and 17:00-18:59 lower
// (the first free gaps after DLU lectures), night below an hour the student dragged a task off once. Sleep is
// worst: work that has to go outside the day takes 7:00 or 22:00 before 2:00.
const TARGET = [...Array(6).fill(-1.5), -1, -0.6, ...Array(14).fill(0.4), -0.6, -1] as number[];
for (const h of [11, 12, 17, 18]) TARGET[h] = 0.2;
/** At least half of these local half hours are day hours of the cold prior: 21:00 to 22:30 and 7:00 to 9:00 are. */
export const inDay = (halves: ArrayLike<number>) => {
  let day = 0;
  for (let i = 0; i < halves.length; i++) day += TARGET[halves[i] >> 1] > 0 ? 1 : -1;
  return day >= 0;
};

/** Hour weights theta with m @ theta near target, under a small ridge. */
function priorHours(m: number[][], target: number[]): number[] {
  const n = target.length;
  const mtm = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => m.reduce((s, r) => s + r[i] * r[j], 0) + (i === j ? 0.1 : 0)));
  return solve(mtm, Array.from({ length: n }, (_, i) => m.reduce((s, r, k) => s + r[i] * target[k], 0)));
}

/** The prior lives in theta, so each hour's data overrides it there. */
export const THETA0: number[] = [...priorHours(KERNEL.map((r) => r.map((v) => LEARNED_W * v)), TARGET), ...Array(DIM - HOURS).fill(0)];
const WAVE = Array.from({ length: 48 }, (_, i) => { const t = (2 * Math.PI * (i + 0.5)) / 48; return [1, Math.cos(t), Math.sin(t)]; });

export interface Fit { theta: number[]; inv: number[][] }

/** x of one start: hour and kind columns averaged over its cells (local half hours of day), then pace 2p - 1. */
export function features(kind: TaskKind, arrival: number, deadline: number, start: number, halves: ArrayLike<number>): number[] {
  const x = new Array<number>(DIM).fill(0), n = halves.length;
  for (let c = 0; c < n; c++) { const row = KERNEL[Math.floor(halves[c] / 2)]; for (let h = 0; h < HOURS; h++) x[h] += row[h]; }
  for (let h = 0; h < HOURS; h++) x[h] /= n;
  const group = GROUP[kind];
  if (group) {
    const at = HOURS + 3 * (group - 1);
    for (let c = 0; c < n; c++) for (let k = 0; k < 3; k++) x[at + k] += WAVE[halves[c]][k];
    for (let k = 0; k < 3; k++) x[at + k] /= n;
  }
  x[DIM - 1] = 2 * pace(start, arrival, deadline) - 1;
  return x;
}

export const pace = (start: number, arrival: number, deadline: number) => Math.min(1, Math.max(0, (start - arrival) / Math.max(deadline - arrival, 1)));

/** A cold student: A = RIDGE I, b = 0. */
export function cold(): { a: number[][]; b: number[] } {
  return { a: Array.from({ length: DIM }, (_, i) => Array.from({ length: DIM }, (_, j) => (i === j ? RIDGE : 0))), b: Array(DIM).fill(0) };
}

/** Learned wire state as matrices; empty is cold. */
export function stateOf(l: Learned): { a: number[][]; b: number[] } {
  if (!l.b.length) return cold();
  return { a: Array.from({ length: DIM }, (_, i) => l.a.slice(i * DIM, (i + 1) * DIM)), b: [...l.b] };
}

/** Posterior under the prior N(THETA0, I / RIDGE); the stored `a` already holds RIDGE * I. */
export function priorFit(a: number[][], b: number[]): Fit {
  return { theta: solve(a, b.map((v, i) => v + RIDGE * THETA0[i])), inv: inverse(a) };
}

/** Learned value of x with its exploration bonus. */
export function value(f: Fit, x: number[]): number {
  let dot = 0, q = 0;
  for (let i = 0; i < DIM; i++) {
    dot += x[i] * f.theta[i];
    let r = 0;
    for (let j = 0; j < DIM; j++) r += x[j] * f.inv[j][i];
    q += r * x[i];
  }
  return LEARNED_W * (dot + ALPHA * Math.sqrt(Math.max(q, 0)));
}

/** `value` for many starts sharing a kind and window, with no exploration bonus for the late half: x = h + p e_last, so h's quadratic terms are cached per distinct cell window. */
export function valuer(f: Fit, kind: TaskKind, arrival: number, deadline: number) {
  const memo = new Map<string, [number, number, number]>(), L = DIM - 1, iLL = f.inv[L][L], tL = f.theta[L];
  return (start: number, halves: ArrayLike<number>): number => {
    const key = Array.prototype.join.call(halves, ",");
    let m = memo.get(key);
    if (!m) {
      const h = features(kind, 0, 1, 0, halves);
      h[L] = 0;
      let dot = 0, q = 0, cross = 0;
      for (let i = 0; i < L; i++) {
        dot += h[i] * f.theta[i];
        let r = 0;
        for (let j = 0; j < L; j++) r += h[j] * f.inv[j][i];
        q += r * h[i];
        cross += h[i] * f.inv[i][L];
      }
      memo.set(key, (m = [dot, q, cross]));
    }
    const p = 2 * pace(start, arrival, deadline) - 1, early = Math.min(p, 0); // nothing to explore in leaving it late
    return LEARNED_W * (m[0] + p * tL + ALPHA * Math.sqrt(Math.max(m[1] + 2 * early * m[2] + early * early * iLL, 0)));
  };
}
