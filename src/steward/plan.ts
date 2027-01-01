/** Steward: place new and edited pieces of any length at starts on a 30 min grid, around busy time,
 *  and make room for one with no free start before its deadline (swap). An urgent piece may start at
 *  now instead. It began as zenflow's v9 policy (`services/bandit/src/plan.py`) and is zen's own since 2027-01. Pure. */
import { inDay, priorFit, stateOf, valuer, type Fit } from "./linucb";
import { DAY_MS, GRID_MS, HOUR_MS, localCells, localDay, MIN_MS, slotScores, type Span, waitPenalty } from "./score";
import type { Change, ChangeReason, Piece, PlanRequest, PlanResponse } from "./types";

const AWAY_MS = 3 * HOUR_MS; // a Later start keeps 3 h from now and from the start it left
const GAP_MS = 15 * MIN_MS; // a start that keeps 15 min clear of busy time on both sides wins when one exists
const LATE_DAYS = 14; // days past the deadline a late sitting looks for free time before it overlaps
const URGENT_MS = 3 * HOUR_MS; // a piece due sooner may start at now, off the grid
const STEP_MIN = 5; // lengths are multiples of 5 min
const WIDEN_MIN = [60, 120, 180]; // ranges grow by these before relax drops them
const SIT_GAPS = [180, 120, 30, 0]; // minutes between a piece's own sittings, widest first
const MAX_PER_DAY = 3; // sittings of one piece on one local day, more only when the alternative is the night
const WHOLE_MIN = 60; // a sitting shorter than this is over before the work gets going: only when nothing longer fits

const USED_V = 0.8; // learned value of a night hour after two good signals; one gives about 0.5

type Sitting = [pid: string, start: number, minutes: number];
type Tier = [gap: number, cap: number] | null;
type Sit = [start: number, minutes: number];

const ceil = (a: number, b: number) => -Math.floor(-a / b);
const fdiv = (a: number, b: number) => Math.floor(a / b);
const cellsOf = (minutes: number) => ceil(minutes, 30);
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const any = (a: ArrayLike<number>) => { for (let i = 0; i < a.length; i++) if (a[i]) return true; return false; };
const firstTrue = (a: ArrayLike<number>) => { for (let i = 0; i < a.length; i++) if (a[i]) return i; return 0; };

/** Length of each of `k` sittings for `rem` minutes: up to the grid, within minSit and maxSit. */
const per = (p: Piece, rem: number, k: number) => Math.min(p.maxSit, Math.max(p.minSit, cellsOf(ceil(rem, k)) * 30));
const ranges = (p: Piece) => p.ranges ?? [];
const daysOf = (p: Piece) => p.days ?? [];

/** `awake`: only starts in waking hours, see `waking`; `up` keeps those of each kind and length, the same for the whole plan. */
interface Ctx { now: number; tz: string; c0: number; fit: Fit; pieces: Map<string, Piece>; awake?: boolean; up: Map<string, Uint8Array> }

class State {
  constructor(
    public busy: Span[],
    public sits: Map<string, Sit[]>,
    public rem: Map<string, number>,
    public late = new Set<string>(),
    public outside = new Set<string>(),
    public early = new Set<string>(),
  ) {}

  copy(): State {
    return new State([...this.busy], new Map([...this.sits].map(([k, v]) => [k, [...v]])), new Map(this.rem), new Set(this.late), new Set(this.outside), new Set(this.early));
  }

  /** A copy without the sittings `out`; their time is free again. */
  drop(out: readonly Sitting[]): State {
    const st = this.copy();
    for (const [pid, a, m] of out) {
      st.busy.splice(st.busy.findIndex(([x, y]) => x === a && y === a + m * MIN_MS), 1);
      const own = st.sits.get(pid)!;
      own.splice(own.findIndex(([x, y]) => x === a && y === m), 1);
    }
    return st;
  }

  own(id: string) { return this.sits.get(id)!; }
  left(id: string) { return this.rem.get(id)!; }
}

/** Per start from cell `first` (n of them): its `span` minutes lie in one clock range and its day is allowed. A range past midnight belongs to the day before. */
function allowed(ctx: Ctx, p: Piece, first: number, n: number, span: number): Uint8Array {
  const rs = ranges(p), ds = daysOf(p), ok = new Uint8Array(n);
  if (!rs.length && !ds.length) return ok.fill(1);
  const { days, halves } = localCells(first, n, ctx.tz);
  const onDay = (d: number) => !ds.length || ds.includes(d);
  for (let i = 0; i < n; i++) {
    const minute = halves[i] * 30;
    if (!rs.length) { ok[i] = onDay(days[i]) ? 1 : 0; continue; }
    for (const [a, b] of rs) {
      if ((a <= minute && minute + span <= b && onDay(days[i])) || (a <= minute + 1440 && minute + 1440 + span <= b && onDay(days[i] - 1))) { ok[i] = 1; break; }
    }
  }
  return ok;
}

/** `allowed` for a late sitting: only its start lies in a range; its days bind only starts that still end by the deadline. */
function lateAllowed(ctx: Ctx, p: Piece, m: number, n: number): Uint8Array {
  const point = fdiv(p.deadlineMs - m * MIN_MS, GRID_MS) + 1 - ctx.c0;
  const strict = allowed(ctx, p, ctx.c0, n, 30), loose = allowed(ctx, { ...p, days: [] }, ctx.c0, n, 30);
  return strict.map((v, i) => (i < point ? v : loose[i]));
}

/** Whether local half hours are the day's, or hours this student has shown they use. Two tasks done at or dragged to 23:00 open it, so no hour is ever closed. */
function awakeIn(ctx: Ctx, p: Piece) {
  const v = valuer(ctx.fit, p.kind, 0, 2); // the hour alone: pace held at its middle
  return (halves: ArrayLike<number>) => inDay(halves) || v(1, halves) >= USED_V;
}

/** Per start from c0: its `cells` are waking hours. */
function waking(ctx: Ctx, p: Piece, n: number, cells: number): Uint8Array {
  const key = `${p.kind} ${cells}`, had = ctx.up.get(key);
  if (had && had.length >= n) return had;
  const { halves } = localCells(ctx.c0, n + cells - 1, ctx.tz), awake = awakeIn(ctx, p);
  const up = new Uint8Array(n).map((_, i) => (awake(halves.subarray(i, i + cells)) ? 1 : 0));
  ctx.up.set(key, up);
  return up;
}

/** Half hours of `sits` outside waking hours, those of sleep (0:00 to 6:00) counted three times. */
function nightCells(ctx: Ctx, p: Piece, sits: Sit[]): number {
  const awake = awakeIn(ctx, p), six = 12;
  let out = 0;
  for (const [a, m] of sits) for (const h of localCells(fdiv(a, GRID_MS), cellsOf(m), ctx.tz).halves) if (!awake([h])) out += h < six ? 3 : 1;
  return out;
}

/** First grid cell a piece may start in: now, or its earliest start when later. */
function firstCell(ctx: Ctx, p: Piece): number {
  let c = ctx.c0;
  for (const b of [p.notBeforeMs, p.preferAfterMs]) if (b != null) c = Math.max(c, ceil(b, GRID_MS));
  return c;
}

/** Local days from the piece's first allowed cell to its deadline, at least 1. */
const spanDays = (ctx: Ctx, p: Piece) => Math.max(1, localDay(p.deadlineMs - 1, ctx.tz) - localDay(firstCell(ctx, p) * GRID_MS, ctx.tz) + 1);

/** Spacing tiers for `k` new sittings, tried in order. [null] for one sitting of a piece with none placed. In waking hours a day may hold them all. */
function tiers(k: number, own: boolean, days: number, awake = false): Tier[] {
  if (k === 1 && !own) return [null];
  const cap = Math.min(MAX_PER_DAY, ceil(k, days));
  return [...new Set([cap, MAX_PER_DAY, ...(awake && k > MAX_PER_DAY ? [k] : [])])].flatMap((c) => SIT_GAPS.map((g): Tier => [g, c]));
}

/** Per start from c0: its `m` minutes keep the tier's gap to each of the piece's own sittings, on a day holding fewer than the cap of them. */
function apart(ctx: Ctx, st: State, p: Piece, m: number, n: number, [gap, cap]: [number, number]): Uint8Array {
  const own = st.own(p.id), ok = new Uint8Array(n).fill(1);
  for (let i = 0; i < n; i++) {
    const s = (ctx.c0 + i) * GRID_MS;
    for (const [a, len] of own) if (!(s + (m + gap) * MIN_MS <= a || s >= a + (len + gap) * MIN_MS)) { ok[i] = 0; break; }
  }
  const days = own.map(([a]) => localDay(a, ctx.tz));
  const full = new Set(days.filter((d) => days.filter((x) => x === d).length >= cap));
  if (full.size) {
    const { days: cd } = localCells(ctx.c0, n, ctx.tz);
    for (let i = 0; i < n; i++) if (full.has(cd[i])) ok[i] = 0;
  }
  return ok;
}

/** The time a sitting's wait counts from: the piece's first cell. Revision takes turns instead, even ones up to the day before it is due. */
function turn(ctx: Ctx, st: State, p: Piece, m: number): number {
  const from = firstCell(ctx, p) * GRID_MS;
  if (p.kind !== "EXAM_PREP") return from;
  const j = st.own(p.id).length, k = j + ceil(st.left(p.id), m);
  const last = Math.max(from, p.deadlineMs - DAY_MS);
  return k > 1 ? from + (Math.min(j, k - 1) / (k - 1)) * (last - from) : last;
}

/** Score of each start cell from c0 for a sitting of `m` minutes ending by `end`, and which are free and allowed. Pace reads `end` as the deadline. */
function starts(ctx: Ctx, st: State, p: Piece, m: number, end: number, late = false): { scores: Float64Array; usable: Uint8Array; up: Uint8Array } | null {
  const last = fdiv(end - m * MIN_MS, GRID_MS), first = firstCell(ctx, p);
  if (last < first) return null;
  const n = last - ctx.c0 + 1;
  const v = valuer(ctx.fit, p.kind, p.arrivalMs, end);
  const from = turn(ctx, st, p, m);
  const score = (s: number, halves: ArrayLike<number>) => v(s, halves) - waitPenalty(s, from);
  const scores = slotScores(score, ctx.c0, n, cellsOf(m), st.busy, ctx.tz, st.own(p.id).map(([a]) => a));
  const ok = late ? lateAllowed(ctx, p, m, n) : allowed(ctx, p, ctx.c0, n, m);
  const up = waking(ctx, p, n, cellsOf(m));
  for (let i = 0; i < n; i++) ok[i] = ok[i] && Number.isFinite(scores[i]) && i >= first - ctx.c0 && (!ctx.awake || up[i]) ? 1 : 0;
  return { scores, usable: ok, up };
}

/** Soft filter: keep only the `keep` starts when at least one is usable. */
function prefer(usable: Uint8Array, keep: (i: number) => boolean): Uint8Array {
  const both = usable.map((v, i) => (v && keep(i) ? 1 : 0));
  return any(both) ? both : usable;
}

interface PickOpts { late?: boolean; back?: number | null; tier?: Tier; pack?: boolean }

/** Best free start cell for one sitting of `m` minutes ending by `end`, earliest on ties, kept apart by `tier`.
 *  With `back`, the latest free start before cell `back`, unscored; with `pack`, the earliest usable, unscored and unfiltered. */
function pick(ctx: Ctx, st: State, p: Piece, m: number, end: number, { late = false, back = null, tier = null, pack = false }: PickOpts = {}): number | null {
  const found = starts(ctx, st, p, m, end, late);
  if (!found) return null;
  const { scores, up } = found;
  let usable = found.usable;
  const n = usable.length;
  if (tier) { const ap = apart(ctx, st, p, m, n, tier); usable = usable.map((v, i) => v & ap[i]); }
  if (back != null) usable = usable.map((v, i) => (v && i < back - ctx.c0 ? 1 : 0));
  if (!any(usable)) return null;
  usable = prefer(usable, (i) => up[i] === 1);
  if (pack) return ctx.c0 + firstTrue(usable);
  if (p.awayMs != null) {
    const away = p.awayMs;
    usable = prefer(usable, (i) => { const s = (ctx.c0 + i) * GRID_MS; return s >= ctx.now + AWAY_MS && Math.abs(s - away) >= AWAY_MS; });
  }
  if (st.busy.length) {
    const near = new Uint8Array(n);
    for (const [a, b] of st.busy) {
      const to = Math.min(n, ceil(b + GAP_MS, GRID_MS) - ctx.c0);
      for (let i = Math.max(0, fdiv(a - GAP_MS - m * MIN_MS, GRID_MS) + 1 - ctx.c0); i < to; i++) near[i] = 1;
    }
    usable = prefer(usable, (i) => !near[i]);
  }
  if (back != null) { let last = 0; for (let i = 0; i < n; i++) if (usable[i]) last = i; return ctx.c0 + last; }
  let best = -1, top = -Infinity;
  for (let i = 0; i < n; i++) if (usable[i] && (best < 0 || scores[i] > top)) { best = i; top = scores[i]; }
  return ctx.c0 + Math.max(best, 0);
}

function sit(st: State, pid: string, a: number, minutes: number) {
  st.busy.push([a, a + minutes * MIN_MS]);
  st.own(pid).push([a, minutes]);
}

function place(st: State, p: Piece, a: number, m: number) {
  sit(st, p.id, a, m);
  st.rem.set(p.id, Math.max(0, st.left(p.id) - m));
}

/** A copy with `p`'s work in `k` even sittings placed as `pick` places them for `q`, until it is placed or one finds no start. */
function sittings(ctx: Ctx, st: State, p: Piece, q: Piece, k: number, back: number | null, tier: Tier, pack: boolean): State {
  const trial = st.copy();
  for (let left = k; trial.left(p.id); left--) {
    const len = Math.min(per(p, trial.left(p.id), Math.max(1, left)), trial.left(p.id));
    const cell = pick(ctx, trial, q, len, p.deadlineMs, { back, tier, pack });
    if (cell == null) break;
    place(trial, p, cell * GRID_MS, len);
  }
  return trial;
}

/** Place the piece before its deadline in the fewest sittings that fit, at most `most`, kept apart by the first tier that fits.
 *  Within a tier the piece tries its ranges, or each of `wide` in turn. Scored picks that fail retry packed. */
function fill(ctx: Ctx, st: State, p: Piece, back: number | null = null, most: number | null = null, wide: [number, number][][] = []): State | null {
  const rem = st.left(p.id), own = st.own(p.id).length > 0;
  if (!rem) return null; // shortcut: Python divides by zero here; nothing left to place is no fit
  const top = most == null ? ceil(rem, p.minSit) : Math.min(most, ceil(rem, p.minSit));
  const qs = wide.length ? wide.map((r) => ({ ...p, ranges: r })) : [p];
  const days = spanDays(ctx, p);
  for (let k = ceil(rem, p.maxSit); k <= top; k++) {
    if (ceil(rem, k) > p.maxSit) continue;
    const ts = tiers(k, own, days, ctx.awake);
    // a range that packing from the earliest start fails under the loosest tier is skipped
    const live = qs.filter((q) => ts[0] === null || !sittings(ctx, st, p, q, k, back, ts[ts.length - 1], true).left(p.id));
    // the first tier that fits; when that takes night hours, the loosest one if it takes fewer
    let best: State | null = null, least = Infinity;
    for (const tier of ts) {
      if (best && tier !== ts[ts.length - 1]) continue;
      for (const q of live)
        for (const pack of tier && back == null ? [false, true] : [false]) {
          const trial = sittings(ctx, st, p, q, k, back, tier, pack);
          if (trial.left(p.id)) continue;
          const night = ctx.awake || ranges(p).length ? 0 : nightCells(ctx, p, trial.own(p.id).slice(st.own(p.id).length));
          if (night < least) { best = trial; least = night; }
          if (!night) return trial;
        }
    }
    if (best) return best;
  }
  return null;
}

/** A guessed length cut in 30 min steps down to minWorkMinutes, the longest that fits. */
function shrink(ctx: Ctx, st: State, p: Piece): State | null {
  if (p.minWorkMinutes == null) return null;
  const rem = st.left(p.id), lo = p.minWorkMinutes;
  for (let work = p.workMinutes - 30; work > lo - 30; work -= 30) {
    const cut = p.workMinutes - Math.max(work, lo);
    if (cut >= rem) break; // started sittings already hold this length
    const trial = st.copy();
    trial.rem.set(p.id, rem - cut);
    const done = fill(ctx, trial, p, null, ceil(rem, p.maxSit));
    if (done) return done;
  }
  return null;
}

const overlaps = (s: number, m: number, a: number, len: number) => a < s + m * MIN_MS && s < a + len * MIN_MS;

/** One sitting of `p` at the start that hits the fewest movable sittings, then the best score, then the earliest; each hit re-placed before its own deadline. */
function room(ctx: Ctx, st: State, p: Piece, m: number, movable: Sitting[], tier: Tier): State | null {
  const found = starts(ctx, st.drop(movable), p, m, p.deadlineMs);
  if (!found) return null;
  const { scores } = found;
  let ok = found.usable;
  if (tier) { const ap = apart(ctx, st, p, m, ok.length, tier); ok = ok.map((v, i) => v & ap[i]); }
  const idx: { i: number; s: number; hits: number }[] = [];
  for (let i = 0; i < ok.length; i++) {
    if (!ok[i]) continue;
    const s = (ctx.c0 + i) * GRID_MS;
    idx.push({ i, s, hits: movable.filter(([, a, len]) => overlaps(s, m, a, len)).length });
  }
  idx.sort((x, y) => x.hits - y.hits || scores[y.i] - scores[x.i] || x.s - y.s);
  next: for (const { s } of idx) {
    const hit = movable.filter(([, a, len]) => overlaps(s, m, a, len));
    const trial = st.drop(hit);
    place(trial, p, s, m);
    for (const [qid, , len] of [...hit].sort((x, y) => ctx.pieces.get(x[0])!.deadlineMs - ctx.pieces.get(y[0])!.deadlineMs || cmp(x[0], y[0]))) {
      const q = ctx.pieces.get(qid)!;
      const cell = pick(ctx, trial, q, len, q.deadlineMs);
      if (cell == null) continue next;
      place(trial, q, cell * GRID_MS, len);
    }
    return trial;
  }
  return null;
}

/** Make room for the piece, a sitting at a time. Movable: sittings not ended of pieces due after it; for a bounded piece also
 *  unstarted sittings of unranged pieces, and of other ranged pieces due with it. Fixed time never moves. */
function swap(ctx: Ctx, st: State, p: Piece): State | null {
  const bound = ranges(p).length > 0 || daysOf(p).length > 0;
  const moves = (q: Piece, a: number, m: number) => {
    if (q.deadlineMs > p.deadlineMs && a + m * MIN_MS > ctx.now) return true;
    if (!bound || a <= ctx.now || q.id === p.id) return false;
    return !ranges(q).length || (ranges(p).length > 0 && ranges(q).length > 0 && q.deadlineMs === p.deadlineMs);
  };
  const movable = (s: State): Sitting[] => [...s.sits].flatMap(([qid, own]) => own.filter(([a, m]) => moves(ctx.pieces.get(qid)!, a, m)).map(([a, m]): Sitting => [qid, a, m]));
  if (!movable(st).length) return null;
  const rem = st.left(p.id), k = ceil(rem, p.maxSit), m = per(p, rem, k);
  tier: for (const tier of tiers(k, st.own(p.id).length > 0, spanDays(ctx, p))) {
    let trial = st;
    while (trial.left(p.id)) {
      const r = room(ctx, trial, p, Math.min(m, trial.left(p.id)), movable(trial), tier);
      if (!r) continue tier;
      trial = r;
    }
    return trial;
  }
  return null;
}

/** Walk back from preferAfterMs inside the ranges, then widen the ranges, then drop them, then walk back without them. */
function relax(ctx: Ctx, st: State, p: Piece): State | null {
  if (ranges(p).length && p.preferAfterMs != null) {
    const done = fill(ctx, st, { ...p, preferAfterMs: undefined }, ceil(p.preferAfterMs, GRID_MS));
    if (done) { done.early.add(p.id); return done; }
  }
  let done: State | null = null;
  if (ranges(p).length) {
    const wide = WIDEN_MIN.map((w) => ranges(p).map(([a, b]): [number, number] => [Math.max(0, a - w), Math.max(b, Math.min(1440, b + w))]));
    done = fill(ctx, st, p, null, null, wide) ?? fill(ctx, st, { ...p, ranges: [] });
  }
  if (!done && p.preferAfterMs != null) {
    done = fill(ctx, st, { ...p, ranges: [], preferAfterMs: undefined }, ceil(p.preferAfterMs, GRID_MS));
    if (done) done.early.add(p.id);
  }
  if (!done) return null;
  const fresh = done.own(p.id).slice(st.own(p.id).length);
  if (fresh.some(([a, m]) => !allowed(ctx, p, fdiv(a, GRID_MS), 1, m)[0])) done.outside.add(p.id);
  return done;
}

/** Place the piece past its deadline: the best free start that ends by the deadline under a tier, else up to a day past,
 *  else on the first of LATE_DAYS with free time, else overlap from the first allowed start, each sitting after the last. */
function late(ctx: Ctx, st0: State, p: Piece): State {
  const rem = st0.left(p.id), k = ceil(rem, p.maxSit), m = per(p, rem, k);
  const end = Math.max(ctx.now, p.deadlineMs) + DAY_MS;
  const ts = tiers(k, st0.own(p.id).length > 0, spanDays(ctx, p));
  const uniq: Tier[] = [];
  for (const t of [...ts, null]) if (!uniq.some((u) => u === t || (u && t && u[0] === t[0] && u[1] === t[1]))) uniq.push(t);
  const steps: [number, Tier][] = [...ts.map((t): [number, Tier] => [p.deadlineMs, t]), ...uniq.map((t): [number, Tier] => [end, t])];
  for (let d = 1; d < LATE_DAYS; d++) steps.push([end + d * DAY_MS, null]);
  const first = firstCell(ctx, p), n = fdiv(end - m * MIN_MS, GRID_MS) - ctx.c0 + 1;
  let fallback = first;
  if (n > first - ctx.c0) {
    const ok = lateAllowed(ctx, p, m, n).map((v, i) => (v && i >= first - ctx.c0 ? 1 : 0));
    fallback = any(ok) ? ctx.c0 + firstTrue(ok) : first;
  }
  const st = st0.copy();
  while (st.left(p.id)) {
    const len = Math.min(m, st.left(p.id));
    let cell: number | null = null;
    // it misses its deadline either way, so it waits for the day
    for (const c of [{ ...ctx, awake: true }, ctx]) {
      for (const [e, t] of steps) if ((cell = pick(c, st, p, len, e, { late: true, tier: t })) != null) break;
      if (cell != null) break;
    }
    if (cell == null) { cell = Math.max(fallback, ...st.own(p.id).map(([a, l]) => ceil(a + l * MIN_MS, GRID_MS))); st.late.add(p.id); }
    place(st, p, cell * GRID_MS, len);
  }
  return st;
}

/** An urgent piece starts at now in one sitting, floored to 5 min before the deadline; sittings of pieces due after it give way. */
function urgent(ctx: Ctx, st: State, p: Piece): State | null {
  if (!(0 < p.deadlineMs - ctx.now && p.deadlineMs - ctx.now < URGENT_MS) || (p.notBeforeMs ?? 0) > ctx.now) return null;
  const step = STEP_MIN * MIN_MS;
  const cuts = new Map<string, number>(), key = (q: string, a: number, m: number) => `${q}|${a}|${m}`;
  let start = ctx.now;
  for (const [qid, own] of st.sits) for (const [a, m] of own) if (a < ctx.now && ctx.now < a + m * MIN_MS) {
    const c = Math.min(m, fdiv(ctx.now - a + fdiv(step, 2), step) * STEP_MIN);
    cuts.set(key(qid, a, m), c);
    start = Math.max(start, a + c * MIN_MS);
  }
  const m = Math.min(st.left(p.id), fdiv(p.deadlineMs - start, step) * STEP_MIN);
  if (m < STEP_MIN) return null;
  const end = start + m * MIN_MS;
  const hit: Sitting[] = [...st.sits].flatMap(([qid, own]) => own.filter(([a, len]) => a < end && ctx.now < a + len * MIN_MS).map(([a, len]): Sitting => [qid, a, len]));
  if (hit.some(([qid]) => ctx.pieces.get(qid)!.deadlineMs <= p.deadlineMs)) return null;
  let trial = st.drop(hit);
  if (trial.busy.some(([a, b]) => a < end && start < b)) return null;
  place(trial, p, start, m);
  for (const [qid, a, len] of [...hit].sort((x, y) => ctx.pieces.get(x[0])!.deadlineMs - ctx.pieces.get(y[0])!.deadlineMs || cmp(x[0], y[0]) || x[1] - y[1])) {
    const q = ctx.pieces.get(qid)!, cut = cuts.get(key(qid, a, len)) ?? 0;
    if (cut) sit(trial, qid, a, cut);
    if (len === cut) continue;
    const pending = trial.left(qid);
    trial.rem.set(qid, len - cut);
    trial = fill(ctx, trial, q) ?? late(ctx, trial, q);
    trial.rem.set(qid, pending);
  }
  return trial;
}

/** Slots stay where they are; started ones even on an open piece. Each piece with work left is placed by earliest deadline,
 *  bounded before unbounded. Waking hours first: free time in whole sittings, a shrunk guess, a swap, then shorter sittings.
 *  Then any hour: free time, a shrunk guess, now when urgent, a swap, relaxed hours, then late. */
export function plan(req: PlanRequest): PlanResponse {
  const { a, b } = stateOf(req.learned);
  const ctx: Ctx = { now: req.nowMs, tz: req.timezone, c0: ceil(req.nowMs, GRID_MS), fit: priorFit(a, b), pieces: new Map(req.pieces.map((p) => [p.id, p])), up: new Map() };
  let st = new State(req.fixed.map((i): Span => [i.startMs, i.endMs]), new Map(), new Map());
  for (const p of req.pieces) {
    const keep = p.slots.filter((s) => !p.open || s.startMs <= ctx.now).map((s): Sit => [s.startMs, s.durationMinutes]);
    st.busy.push(...keep.map(([s, m]): Span => [s, s + m * MIN_MS]));
    st.sits.set(p.id, keep);
    st.rem.set(p.id, Math.max(0, p.workMinutes - keep.reduce((t, [, m]) => t + m, 0)));
  }
  const bounded = (p: Piece) => ranges(p).length > 0 || daysOf(p).length > 0;
  const queue = req.pieces.filter((p) => st.left(p.id) > 0).sort((x, y) => x.deadlineMs - y.deadlineMs || Number(!bounded(x)) - Number(!bounded(y)) || cmp(x.id, y.id));
  for (const p of queue) {
    if (!st.left(p.id)) continue;
    // stated hours take whole sittings, moving a task without hours, before they split
    const ranged = ranges(p).length > 0, rem = st.left(p.id), fewest = ceil(rem, p.maxSit);
    const day = { ...ctx, awake: true };
    const atLeast = Math.max(p.minSit, Math.min(WHOLE_MIN, rem, p.maxSit));
    const whole = { ...p, minSit: atLeast, minWorkMinutes: p.minWorkMinutes == null ? undefined : Math.max(p.minWorkMinutes, Math.min(WHOLE_MIN, p.workMinutes)) };
    st = (ranged ? fill(day, st, p, null, fewest) ?? fill(ctx, st, p, null, fewest) ?? swap(ctx, st, p) : null)
      ?? fill(day, st, whole, null, Math.max(fewest, fdiv(rem, atLeast)))
      ?? shrink(day, st, whole)
      ?? (!ranged ? swap(day, st, whole) : null)
      ?? (whole.minSit > p.minSit || whole.minWorkMinutes !== p.minWorkMinutes ? fill(day, st, p) : null)
      ?? fill(ctx, st, p)
      ?? shrink(ctx, st, p)
      ?? urgent(ctx, st, p)
      ?? (!ranged ? swap(ctx, st, p) : null)
      ?? relax(day, st, p)
      ?? relax(ctx, st, p)
      ?? late(ctx, st, p);
  }
  return respond(req, st);
}

function respond(req: PlanRequest, st: State): PlanResponse {
  const changes: Change[] = [];
  const sorted = (xs: Sit[]) => [...xs].sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  for (const p of req.pieces) {
    const before = sorted(p.slots.map((s): Sit => [s.startMs, s.durationMinutes])), after = sorted(st.own(p.id));
    if (before.length === after.length && before.every(([a, m], i) => a === after[i][0] && m === after[i][1])) continue;
    const sum = (xs: Sit[]) => xs.reduce((t, [, m]) => t + m, 0);
    let reason: ChangeReason;
    if (st.late.has(p.id) || after.some(([a, m]) => a + m * MIN_MS > p.deadlineMs)) reason = "late";
    else if (sum(after) < Math.max(p.workMinutes, sum(before))) reason = "shortened";
    else if (after.length > Math.max(1, before.length)) reason = "split";
    else reason = "moved";
    changes.push({
      id: p.id, title: "", reason,
      from: before.length ? { startMs: before[0][0], durationMinutes: before[0][1] } : null,
      to: after.map(([startMs, durationMinutes]) => ({ startMs, durationMinutes })),
      outside: st.outside.has(p.id), early: st.early.has(p.id),
    });
  }
  return { changes, later: [] };
}
