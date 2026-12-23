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

/** One install's measures, as evalx's student_metrics and schedule_metrics give one student's. NaN when it has no such case. */
export function installMetrics(rows: Ev[], now: number) {
  const n = (e: Ev["e"]) => rows.filter((r) => r.e === e).length;
  const judged = reviews(rows), kept = n("kept"), moved = judged.length - kept;
  const user = n("created") + n("moved") + n("edited") + n("deleted") + n("done");
  const shifted = rows.filter((r) => r.e === "system_move" && (r.reason ?? "moved") === "moved").length;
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
  const placed = [...last.values()].filter((r) => r.deadline !== undefined && r.start! + r.dur * 60 <= now);
  const facts = placed.map((r) => {
    const end = r.start! + r.dur * 60, windowH = (r.deadline! - r.arrival) / H, leftH = (r.deadline! - end) / H;
    return { late: end > r.deadline!, windowH, leftH, night: asleep(r.start!, r.dur), pace: r.deadline! > r.arrival ? Math.min(1, Math.max(0, (r.start! - r.arrival) / (r.deadline! - r.arrival))) : NaN, done: done.has(r.sid) };
  });
  return {
    created: n("created"),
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
export type InstallMetrics = ReturnType<typeof installMetrics>;
export const MEASURES = ["kept_pct", "late_pct", "urgent_late_pct", "soon_late_pct", "night_pct", "last_day_pct", "pace_pct", "moves_per_event", "completion_pct"] as const;

/** Every measure as the mean over installs with a 95% bootstrap CI, plus totals and trends. */
export function metrics(rows: Ev[], now: number, policy?: string) {
  const mine = policy ? rows.filter((r) => r.policy === policy) : rows;
  const byInstall = new Map<string, Ev[]>();
  for (const r of mine) (byInstall.get(r.install) ?? byInstall.set(r.install, []).get(r.install)!).push(r);
  const per = [...byInstall.values()].map((rs) => installMetrics(rs, now));
  const summary = Object.fromEntries(MEASURES.map((m, i) => {
    const vals = per.map((p) => p[m]).filter((v) => !Number.isNaN(v));
    return [m, { mean: mean(vals), ci: bootstrapCI(vals, 1000, i + 1), n: vals.length }];
  })) as Record<(typeof MEASURES)[number], { mean: number; ci: [number, number]; n: number }>;
  const created = mine.filter((r) => r.e === "created");
  const days = new Map<number, number>();
  for (const r of created) { const d = Math.floor((r.at + VN) / DAY); days.set(d, (days.get(d) ?? 0) + 1); }
  const today = Math.floor((now + VN) / DAY);
  const weeks = new Map<number, { kept: number; moved: number; installs: Set<string> }>();
  for (const r of mine) {
    const w = Math.floor((r.at + VN) / (7 * DAY));
    const x = weeks.get(w) ?? weeks.set(w, { kept: 0, moved: 0, installs: new Set() }).get(w)!;
    x.installs.add(r.install);
  }
  for (const r of reviews(mine)) weeks.get(Math.floor((r.at + VN) / (7 * DAY)))![r.e === "kept" ? "kept" : "moved"]++;
  return {
    installs: byInstall.size,
    active7d: new Set(mine.filter((r) => r.at >= now - 7 * DAY).map((r) => r.install)).size,
    tasksCreated: created.length,
    tasksCreated7d: created.filter((r) => r.at >= now - 7 * DAY).length,
    summary,
    events: Object.fromEntries(EVENTS.map((e) => [e, mine.filter((r) => r.e === e).length])) as Record<Ev["e"], number>,
    createdPerDay: Array.from({ length: 30 }, (_, i) => ({ day: today - 29 + i, n: days.get(today - 29 + i) ?? 0 })),
    weekly: [...weeks].sort((a, b) => a[0] - b[0]).slice(-12).map(([w, x]) => ({ week: w, installs: x.installs.size, kept_pct: x.kept + x.moved ? 100 * (1 - x.moved / (x.kept + x.moved)) : null })),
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
