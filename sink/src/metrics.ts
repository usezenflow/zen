// zenflow's v9 evaluation (services/bandit/evalx/metrics.py) on live rows: each install is a student, measured alone,
// then averaged across installs with a bootstrap CI. Real rows have no hidden truth, so fit % (did the slot suit the
// student) is not measurable: kept % stands for it, as it does in the evaluation's primary pair.
import { bootstrapCI } from "./core";

export const EVENTS = ["created", "kept", "moved", "system_move", "done", "deleted", "edited"] as const;
export type Ev = {
  v: 1; policy: string; install: string; sid: string; e: (typeof EVENTS)[number]; at: number;
  type: string; src: string; kind: string; arrival: number; deadline?: number; start?: number; oldStart?: number; dur: number;
  plan?: string; reason?: string;
};

const H = 3600, DAY = 86400, VN = 7 * H;
export const URGENT_H = 72; // evalx URGENT_CLOSE_DAYS: work due within 3 days of arriving
export const SOON_H = 3; // evalx SOON_H, and the steward's URGENT_MS
export const LAST_DAY_SLACK_H = 72; // evalx: last day counts only for work that had more room than this
const WAKE = 7, SLEEP = 23; // the steward's 16 waking hours (WAKING_H)

const mean = (a: number[]) => (a.length ? a.reduce((s, n) => s + n, 0) / a.length : NaN);
const pct = (a: boolean[]) => (a.length ? (100 * a.filter(Boolean).length) / a.length : NaN);

/** True when any 30 min of [start, start+dur) falls outside 07:00 to 23:00 Vietnam time. */
export function asleep(start: number, dur: number): boolean {
  for (let t = start; t < start + dur * 60; t += 1800) {
    const h = Math.floor(((t + VN) % DAY) / H);
    if (h < WAKE || h >= SLEEP) return true;
  }
  return false;
}

/** The steward's placements the student judged: kept, or moved. Dragging one again judges the student's own time, not the steward's. */
function reviews(rows: Ev[]): Ev[] {
  const byHand = new Set<string>();
  return [...rows].sort((a, b) => a.at - b.at).filter((r) => {
    const key = `${r.install}|${r.sid}`;
    if (r.e === "system_move") byHand.delete(key);
    if (r.e !== "moved") return r.e === "kept";
    return !byHand.has(key) && !!byHand.add(key);
  });
}

/** One install's history, worked out once so any period can be measured from it. Only a placement with a deadline counts. */
function history(rows: Ev[]) {
  // each session's last known placement; a deleted one has none
  const last = new Map<string, Ev>();
  for (const r of [...rows].sort((a, b) => a.at - b.at)) {
    const was = last.get(r.sid);
    // a system_move with no start is a sitting the steward removed
    if (r.e === "deleted" || (r.e === "system_move" && r.start === undefined)) last.delete(r.sid);
    else if (r.start !== undefined) last.set(r.sid, r);
    else if (r.e === "edited" && was) last.set(r.sid, { ...was, dur: r.dur }); // an edit row has the new length, no start
  }
  const done = new Set(rows.filter((r) => r.e === "done").map((r) => r.sid));
  const placed = [...last.values()].filter((r) => r.deadline !== undefined).map((r) => {
    const end = r.start! + r.dur * 60, windowH = (r.deadline! - r.arrival) / H, leftH = (r.deadline! - end) / H;
    return { end, late: end > r.deadline!, windowH, leftH, night: asleep(r.start!, r.dur), pace: r.deadline! > r.arrival ? Math.min(1, Math.max(0, (r.start! - r.arrival) / (r.deadline! - r.arrival))) : NaN, done: done.has(r.sid) };
  });
  return { rows, moves: reviews(rows).filter((r) => r.e === "moved"), placed };
}
type History = ReturnType<typeof history>;

/** One install's measures over [from, to), as evalx's student_metrics and schedule_metrics give one student's. NaN when it has no such case.
 *  An event counts when it happened, a placement when its planned time ended. */
function measure(h: History, from: number, to: number) {
  const n = Object.fromEntries(EVENTS.map((e) => [e, 0])) as Record<Ev["e"], number>;
  let shifted = 0;
  for (const r of h.rows) {
    if (r.at < from || r.at >= to) continue;
    n[r.e]++;
    if (r.e === "system_move" && (r.reason ?? "moved") === "moved") shifted++;
  }
  const kept = n.kept, moved = h.moves.filter((r) => r.at >= from && r.at < to).length;
  const user = n.created + n.moved + n.edited + n.deleted + n.done;
  const facts = h.placed.filter((f) => f.end >= from && f.end < to);
  return {
    events: n,
    created: n.created,
    suggestions: kept + moved,
    kept_pct: kept + moved ? 100 * (1 - moved / (kept + moved)) : NaN,
    moves_per_event: user ? shifted / user : NaN,
    late_pct: pct(facts.map((f) => f.late)),
    urgent_late_pct: pct(facts.filter((f) => f.windowH <= URGENT_H).map((f) => f.late)),
    soon_late_pct: pct(facts.filter((f) => f.windowH <= SOON_H).map((f) => f.late)),
    night_pct: pct(facts.map((f) => f.night)),
    last_day_pct: pct(facts.filter((f) => f.windowH > LAST_DAY_SLACK_H).map((f) => f.leftH >= 0 && f.leftH < 24)),
    pace_pct: 100 * mean(facts.map((f) => f.pace).filter((p) => !Number.isNaN(p))),
    completion_pct: pct(facts.map((f) => f.done)),
  };
}
export const installMetrics = (rows: Ev[], now: number) => measure(history(rows), -Infinity, now + 1);
export type InstallMetrics = ReturnType<typeof installMetrics>;
export const MEASURES = ["kept_pct", "late_pct", "urgent_late_pct", "soon_late_pct", "night_pct", "last_day_pct", "pace_pct", "moves_per_event", "completion_pct"] as const;

type Measure = (typeof MEASURES)[number];

/** The ranges the dashboard offers, in days. Anything else means all time. */
export const RANGES = [7, 30, 84] as const;
const DAILY_MAX = 30; // a longer range is drawn in weeks
const MIN_WEEKS = 12, MAX_WEEKS = 104; // all time: wide enough to read, and one row with a wrong clock cannot stretch it

/** Every install over [from, to): each measure's values, and the counts. */
function period(all: History[], from: number, to: number) {
  const per = all.map((h) => measure(h, from, to));
  const events = Object.fromEntries(EVENTS.map((e) => [e, per.reduce((s, p) => s + p.events[e], 0)])) as Record<Ev["e"], number>;
  return {
    values: (m: Measure) => per.map((p) => p[m]).filter((v) => !Number.isNaN(v)),
    events,
    counts: { active: per.filter((p) => EVENTS.some((e) => p.events[e])).length, created: events.created, done: events.done },
  };
}
const means = (p: ReturnType<typeof period>) =>
  ({ ...Object.fromEntries(MEASURES.map((m) => [m, mean(p.values(m))])), ...p.counts }) as Record<Measure, number> & typeof p.counts;

/** Every measure as the mean over installs with a 95% bootstrap CI, its trend, and the same span just before. `days` undefined is all time. */
export function metrics(rows: Ev[], now: number, policy?: string, days?: number) {
  const mine = policy ? rows.filter((r) => r.policy === policy) : rows;
  const byInstall = new Map<string, Ev[]>();
  for (const r of mine) (byInstall.get(r.install) ?? byInstall.set(r.install, []).get(r.install)!).push(r);
  const all = [...byInstall.values()].map(history);
  const today = Math.floor((now + VN) / DAY), midnight = (day: number) => day * DAY - VN;
  const first = mine.reduce((d, r) => Math.min(d, Math.floor((r.at + VN) / DAY)), today);
  const step = days && days <= DAILY_MAX ? 1 : 7;
  const bins = days ? days / step : Math.min(MAX_WEEKS, Math.max(MIN_WEEKS, Math.ceil((today - first + 1) / 7)));
  const start = today - bins * step + 1, from = days ? midnight(start) : -Infinity, to = now + 1;
  const current = period(all, from, to);
  const created = mine.filter((r) => r.e === "created" && r.at >= from && r.at < to);
  return {
    installs: byInstall.size,
    ...current.counts,
    summary: Object.fromEntries(MEASURES.map((m, i) => {
      const vals = current.values(m);
      return [m, { mean: mean(vals), ci: bootstrapCI(vals, 1000, i + 1), n: vals.length }];
    })) as Record<Measure, { mean: number; ci: [number, number]; n: number }>,
    // shifted by whole days, so a day half gone is compared with the same half
    previous: days ? means(period(all, from - days * DAY, to - days * DAY)) : null,
    step,
    trend: Array.from({ length: bins }, (_, i) => {
      const day = start + i * step;
      return { day, ...means(period(all, midnight(day), Math.min(to, midnight(day + step)))) };
    }),
    events: current.events,
    kinds: [...new Set(created.map((r) => r.kind))].sort().map((kind) => ({ kind, created: created.filter((r) => r.kind === kind).length })),
  };
}
export type Metrics = ReturnType<typeof metrics>;

// Free text can only hide in strings or unknown keys: every key is whitelisted and every string is an enum or an id.
const KEYS = new Set(["v", "policy", "install", "sid", "e", "at", "type", "src", "kind", "arrival", "deadline", "start", "oldStart", "dur", "plan", "reason"]);
// Only the shapes the app makes: a looser one would let a student number or a name through.
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const INSTALL = /^([0-9a-f]{32}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
const ENUM: Record<string, ReadonlySet<string>> = {
  e: new Set(EVENTS),
  type: new Set(["TASK", "ASSIGNMENT"]),
  src: new Set(["USER", "LMS", "PORTAL", "AUTO", "DEVICE"]),
  kind: new Set(["STUDY", "EXAM_PREP", "WORK", "SOCIAL", "PERSONAL"]),
  reason: new Set(["moved", "shortened", "split", "deferred", "late"]), // shared/steward.ts ChangeReason
  policy: new Set(["v9"]),
};
const time = (v: unknown) => Number.isInteger(v) && (v as number) > 1e9 && (v as number) < 4e9;

export function validateEv(r: unknown): Ev | null {
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const o = r as Record<string, unknown>;
  if (Object.keys(o).some((k) => !KEYS.has(k)) || o.v !== 1) return null;
  if (typeof o.install !== "string" || !INSTALL.test(o.install) || typeof o.sid !== "string" || !UUID.test(o.sid)) return null;
  if (o.plan !== undefined && (typeof o.plan !== "string" || !UUID.test(o.plan))) return null;
  for (const [k, set] of Object.entries(ENUM)) if ((o[k] !== undefined || k !== "reason") && !set.has(o[k] as string)) return null;
  if (!time(o.at) || !time(o.arrival)) return null;
  for (const k of ["deadline", "start", "oldStart"]) if (o[k] !== undefined && !time(o[k])) return null;
  if (!Number.isInteger(o.dur) || (o.dur as number) < 0 || (o.dur as number) > 24 * 60) return null;
  return o as unknown as Ev;
}

export function validateEvs(b: unknown): { ok: true; rows: Ev[] } | { ok: false; error: string } {
  if (!Array.isArray(b)) return { ok: false, error: "array" };
  if (b.length === 0 || b.length > 500) return { ok: false, error: "size" };
  const rows: Ev[] = [];
  for (const r of b) { const v = validateEv(r); if (!v) return { ok: false, error: "row" }; rows.push(v); }
  return { ok: true, rows };
}
