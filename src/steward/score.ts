/** Slot scoring on a 30 min grid. Pure: `now` is a parameter. Port of zenflow `services/bandit/src/score.py`. */

export const MIN_MS = 60_000;
export const HOUR_MS = 60 * MIN_MS;
export const GRID_MS = 30 * MIN_MS;
export const DAY_MS = 24 * 60 * MIN_MS;
const WAKING_H = 16; // busy hours of a day that count as full load
const SAME_DAY = 0.1; // penalty per sitting of the same piece on the start's day
const SAME_HOUR = 0.3; // per sitting near the same clock time; beats cold gaps (~0.3), not learned ones
const HOUR_SPAN = 2; // hours apart below which two clock times are near
export const MID_W = 0.25; // cold-start middle-of-window entropy weight; outweighs cold UCB edge bonus

export type Span = [number, number];
/** (start ms, local half hours of its cells) -> learned value. */
export type StartScore = (start: number, halves: ArrayLike<number>) => number;

const fdiv = (a: number, b: number) => Math.floor(a / b);
const zones = new Map<string, Intl.DateTimeFormat>();
const offsets = new Map<string, number>();

/** UTC offset of `tz` at `ms`, in ms. Vietnam (the app's zone) is a flat +7 with no lookup. */
export function utcOffset(ms: number, tz: string): number {
  if (tz === "Asia/Ho_Chi_Minh" || tz === "Asia/Saigon") return 7 * HOUR_MS;
  if (tz === "UTC") return 0;
  const key = `${tz}|${fdiv(ms, 15 * MIN_MS)}`; // every zone's transitions fall on a quarter hour
  let off = offsets.get(key);
  if (off === undefined) {
    let f = zones.get(tz);
    if (!f) zones.set(tz, (f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" })));
    const p = Object.fromEntries(f.formatToParts(new Date(fdiv(ms, 1000) * 1000)).map((x) => [x.type, Number(x.value)]));
    off = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - fdiv(ms, 1000) * 1000;
    offsets.set(key, off);
  }
  return off;
}

/** Days since 1970-01-01 of the local date. */
export const localDay = (ms: number, tz: string) => fdiv(ms + utcOffset(ms, tz), DAY_MS);

/** Local day number and half hour of day of `n` grid cells from cell index `first`. */
export function localCells(first: number, n: number, tz: string): { days: Int32Array; halves: Int32Array } {
  const days = new Int32Array(n), halves = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const s = (first + i) * GRID_MS, local = s + utcOffset(s, tz);
    days[i] = fdiv(local, DAY_MS);
    halves[i] = fdiv(((local % DAY_MS) + DAY_MS) % DAY_MS, GRID_MS);
  }
  return { days, halves };
}

/** True for each grid cell that overlaps a busy interval. */
export function busyCells(first: number, n: number, busy: readonly Span[]): Uint8Array {
  const edges = new Int32Array(n + 1);
  for (const [a, b] of busy) {
    const i = Math.max(fdiv(a, GRID_MS) - first, 0), j = Math.min(-fdiv(-b, GRID_MS) - first, n);
    if (j > i) { edges[i]++; edges[j]--; }
  }
  const out = new Uint8Array(n);
  for (let k = 0, run = 0; k < n; k++) { run += edges[k]; out[k] = run > 0 ? 1 : 0; }
  return out;
}

/** Prefix counts of `cells` with a leading 0. */
export function prefix(cells: Uint8Array): Int32Array {
  const out = new Int32Array(cells.length + 1);
  for (let i = 0; i < cells.length; i++) out[i + 1] = out[i] + cells[i];
  return out;
}

/** Penalty of a start (local day, hour): SAME_DAY per sibling on its day, and SAME_HOUR once when any sibling starts near its clock time. */
function spreadPenalty(day: number, hour: number, sib: { day: number; hour: number }[]): number {
  let out = 0, near = false;
  for (const s of sib) {
    near ||= Math.abs(hour - s.hour) < HOUR_SPAN;
    out += SAME_DAY * (day === s.day ? 1 : 0);
  }
  return out + SAME_HOUR * (near ? 1 : 0);
}

/** Binary entropy of the start's fraction p in [arrival, deadline]: 1 at p = 0.5, 0 at both ends. */
export function midEntropy(start: number, arrival: number, deadline: number): number {
  const p = Math.min(1, Math.max(0, (start - arrival) / Math.max(deadline - arrival, 1)));
  if (!(p > 0 && p < 1)) return 0;
  return -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p));
}

/** Busy hours of each local day from `d0` to `d1`: the exact overlap with every interval. */
function busyHours(d0: number, d1: number, busy: readonly Span[], tz: string): Float64Array {
  const out = new Float64Array(d1 - d0 + 1);
  if (!busy.length) return out;
  const edges: number[] = [];
  for (let i = 0; i < d1 - d0 + 2; i++) { const m = (d0 + i) * DAY_MS; edges.push(m - utcOffset(m - utcOffset(m, tz), tz)); }
  for (let d = 0; d < out.length; d++) {
    let s = 0;
    for (const [a, b] of busy) s += Math.max(0, Math.min(edges[d + 1], b) - Math.max(edges[d], a));
    out[d] = s / HOUR_MS;
  }
  return out;
}

/** Score of each start cell: its learned value, minus its day's cubic load penalty and the spread penalty; -inf if it hits busy time. */
export function slotScores(value: StartScore, first: number, nStarts: number, cells: number, busy: readonly Span[], tz: string, siblings: readonly number[] = []): Float64Array {
  const { days, halves } = localCells(first, nStarts + cells - 1, tz);
  const out = new Float64Array(nStarts);
  if (!nStarts) return out;
  let d0 = days[0], d1 = days[0];
  for (let i = 0; i < nStarts; i++) { d0 = Math.min(d0, days[i]); d1 = Math.max(d1, days[i]); }
  const load = busyHours(d0, d1, busy, tz);
  const sib = siblings.map((ms) => { const local = ms + utcOffset(ms, tz); return { day: fdiv(local, DAY_MS), hour: fdiv(((local % DAY_MS) + DAY_MS) % DAY_MS, HOUR_MS) }; });
  const hit = prefix(busyCells(first, nStarts + cells - 1, busy));
  for (let i = 0; i < nStarts; i++) {
    if (hit[i + cells] - hit[i] > 0) { out[i] = -Infinity; continue; }
    let s = value((first + i) * GRID_MS, halves.subarray(i, i + cells));
    s -= (load[days[i] - d0] / WAKING_H) ** 3;
    s -= spreadPenalty(days[i], fdiv(halves[i], 2), sib);
    out[i] = s;
  }
  return out;
}
