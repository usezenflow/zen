import { NLU_KEY, contextVec, learnDeadline, learnDuration, learnKind, learnLocation, learnTitle, parseNluLearned, refreshSampleContext, type NluLearned } from "./nlu/learn";
import { learn, missedReplan, outcome, plan, type Model, type Opts } from "../planner";
import { GRACE, holding } from "../planner/policy";
import { RIPPLE, dayGone, type Win } from "../planner/place";
import { partIdx } from "../planner/features";
import { skipPrep } from "../planner/prep";
import { cosine, effort, forgetWhen as forgetLearned, settleHyp as settleLearned, slipOf } from "../planner/habits";
import { minSitting, padded, resize } from "../planner/split";
import { addClassLog, classLogsOf, classMults } from "./nlu/context";
import { fill, partAt, t } from "./i18n";
import { day, hm, when as at12 } from "./when";
import { holidays } from "./holidays";
import { capOf } from "./rest";
import { kindW } from "./reasons";
import * as stats from "./stats";
import * as store from "./store";
import { loadAreas, loadZenModes } from "./areas-store";
import { type ZenRule, zenWeights } from "../planner/zen";
import { loadWarn, recordMoves, saveWarn, seeMoves } from "./moves";
import type { Action, Cause, Diff, EventType, Gone, Kind, Move, Notice, Rule, Step, Task, TaskEvent, Warn } from "./types";
import type { SeriesOffer } from "./series";

const DAY = 86400_000;
const HOUR_MS = 3600_000;
const kv: stats.Storage = { get: store.kvGet, set: store.kvSet };
let seq = 0;

/** Queues the anonymous stat row for an outcome the model learns from. */
function stat(m: Model, ev: TaskEvent, task: Task) {
  const o = outcome(m, ev, task);
  if (o) void stats.record(kv, { ...o, kind: task.kind, zeroEdit: ev.type === "kept" || ev.type === "done", at: Math.floor(ev.at / 1000), ev: ev.id }).catch(() => {});
}
const uid = () => `${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const dayStart = (ms: number) => new Date(new Date(ms).setHours(0, 0, 0, 0)).getTime();
const ms = (iso?: string) => {
  const v = iso ? new Date(iso).getTime() : NaN;
  return Number.isFinite(v) ? v : undefined;
};

/** `moves`: what the plan moved; `clashes`: classes, exams and busy blocks a time set here lands on; `lost`: tasks that had a time and now have none. */
export interface Result { toast: string; sub?: string; changed: boolean; undo: () => Promise<void>; undoable?: boolean; silent?: boolean; /** the change happened, the user is not told (the 21:30 sweep) */ steps?: Step[]; warn?: Warn[]; moved?: number; moves?: Move[]; clashes?: { mine: Task; fixed: Task }[]; lost?: Task[];
  /** No room: the shrink-to-fit length that is free, or a split across days, for the toast to offer instead of a new time. */
  alt?: { id: string; title: string; minutes?: number; split?: boolean };
  /** A drag that taught a hypothesis: "Chỉ lần này" keeps the time and takes the learning back (see transactNow). */
  once?: () => Promise<void> }

interface Work {
  rung?: number; // the ripple ring that settled the plan (1 = its own days); undefined when it was planned whole or scoped
  timed: Set<string>; // tasks given a time by hand in this transaction, whether or not they had one before (a drag needs a place to come from)
  tasks: Map<string, Task>;
  model: Model;
  events: TaskEvent[];
  now: number;
  toast?: string;
  sub?: string;
  short?: boolean; // a repeat was only partly expanded
  moves: Move[];
  only?: string[]; // planned alone: these ids (and a split task's sittings) may move, every other piece holds
  quiet?: boolean;
  nluDirty?: boolean;
  nlu(): NluLearned;
  log(type: EventType, task: Task, data?: TaskEvent["data"]): void;
}

const BYDAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const rule = (rrule: string) => Object.fromEntries(rrule.split(";").map((kv) => kv.split("="))) as Record<string, string | undefined>;
/** A weekly rule with one more weekday (`d` names one): the weekday joins BYDAY, the rest of the rule stays.
 *  shortcut: a weekly rule with no BYDAY ("n lần mỗi tuần") is left as it is, upgrade when such a series can take a day. */
const withDay = (r: string, d: string) => {
  const p = rule(r), day = rule(d).BYDAY!, days = p.BYDAY?.split(",") ?? [];
  if (p.FREQ !== "WEEKLY" || !days.length || days.includes(day)) return r;
  return Object.entries({ ...p, BYDAY: [...days, day].join(",") }).map(([k, v]) => `${k}=${v}`).join(";");
};
/** Weekdays a rule keeps (JS getDay), or undefined for every day. */
const daysOf = (p: Record<string, string | undefined>) => p.BYDAY?.split(",").map((d) => BYDAY.indexOf(d.slice(-2))).filter((d) => d >= 0);
/** Day-by-day rules: DAILY, or any rule naming weekdays ("thứ 2 hàng tuần", "ngày thường", "mỗi ngày trừ CN"). */
const byDay = (p: Record<string, string | undefined>) => p.FREQ === "DAILY" || (p.FREQ === "WEEKLY" && !!daysOf(p)?.length);
const tod = (ms: number) => ms - dayStart(ms);
/** Calendar day stepping: `+ k * DAY` drifts an hour across a DST change. */
const addDays = (d: number, k: number) => { const x = new Date(d); return new Date(x.getFullYear(), x.getMonth(), x.getDate() + k).getTime(); };

type Occ = { notBefore?: number; deadline?: number };
const MAX_OCC = 35; // a series is made five weeks ahead (the sync horizon); the planner places only the first 30 days

/** Day starts a DAILY, WEEKLY-with-days, MONTHLY or YEARLY rule lands on from `d0`, and whether the list stops short of the rule's own end.
 *  COUNT is the total from `d0`, past days included; only days from today to `upTo` (default: the rule's first stretch) are listed. */
function ruleDays(p: Record<string, string | undefined>, d0: number, now: number, upTo?: number): { days: number[]; short: boolean } {
  const n = Math.max(1, Number(p.INTERVAL) || 1), want = Number(p.COUNT) > 0 ? Number(p.COUNT) : undefined, cap = Math.min(want ?? MAX_OCC, MAX_OCC);
  const u = /^(\d{4})(\d\d)(\d\d)/.exec(p.UNTIL ?? ""), until = u ? new Date(+u[1], +u[2] - 1, +u[3]).getTime() : undefined;
  const monthly = p.FREQ === "MONTHLY", yearly = p.FREQ === "YEARLY";
  const span = want ? (monthly ? 800 : yearly ? 4000 : 90) : yearly ? 400 : 120;
  const end = upTo ?? addDays(d0, span - 1), out: number[] = [];
  const lo = Math.max(d0, dayStart(now)), wd = daysOf(p);
  let seen = 0; // occurrences from d0 on, for COUNT
  // a daily or weekly routine skips public holidays (still counted for COUNT); a monthly or yearly date (rent, a birthday) keeps its day
  const off = monthly || yearly ? undefined : holidays(lo, addDays(end, 1));
  const push = (d: number) => {
    if (d < d0 || d > end || (until !== undefined && d > until) || (want !== undefined && seen >= want)) return;
    seen++;
    if (d >= lo && out.length < cap && !off?.has(d)) out.push(d);
  };
  if (monthly || yearly) {
    const b = new Date(d0);
    for (let k = 0; k < 60 && out.length < cap; k++) {
      const first = yearly ? new Date(b.getFullYear() + k * n, p.BYMONTH ? Number(p.BYMONTH) - 1 : b.getMonth(), 1) : new Date(b.getFullYear(), b.getMonth() + k * n, 1);
      if (first.getTime() > end) break;
      const len = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), set = Number(p.BYSETPOS);
      let day = Number(p.BYMONTHDAY) || b.getDate();
      if (day < 0) day = len + 1 + day;
      if (wd?.length && set) { // "thứ 2 đầu tiên": the nth (or last, -1) weekday of the month
        const same = Array.from({ length: len }, (_, i) => i + 1).filter((x) => new Date(first.getFullYear(), first.getMonth(), x).getDay() === wd[0]);
        day = same.at(set > 0 ? set - 1 : set) ?? 0;
      }
      if (day > 0) push(new Date(first.getFullYear(), first.getMonth(), Math.min(day, len)).getTime());
    }
  } else {
    const mon = (new Date(d0).getDay() + 6) % 7; // every other week counts calendar (Monday) weeks from d0's, not 7-day blocks from d0
    for (let i = 0, d = d0; d <= end && out.length < cap; d = addDays(d0, ++i)) {
      if (p.FREQ === "DAILY" ? i % n === 0 && (!wd?.length || wd.includes(new Date(d).getDay())) : Math.floor((mon + i) / 7) % n === 0 && (!wd?.length ? i % 7 === 0 : wd.includes(new Date(d).getDay()))) push(d);
    }
  }
  const open = n > 1 || monthly || yearly;
  return { days: out, short: (!want && !until && open) || (until !== undefined && until > end) || (want !== undefined && want > MAX_OCC) };
}

/** Expands an rrule into occurrences, each on its own day with the said clock and due time moved onto that day. `short` is set when
 *  only the next stretch of an open-ended rule was made, or the rule is not one we expand, so the toast can say so. */
function occurrences(rrule: string | undefined, now: number, when?: number, due?: number): { list: Occ[]; short?: boolean } {
  if (!rrule) return { list: [{ notBefore: when, deadline: due }] };
  const p = rule(rrule);
  const count = Number(p.COUNT);
  if (p.FREQ === "HOURLY") { // "mỗi 3 tiếng": one task per hour step of the day, from the first hour left
    const n = Math.max(1, Number(p.INTERVAL) || 1), hrs = (p.BYHOUR?.split(",").map(Number) ?? [...Array(24).keys()]).filter(Number.isFinite);
    const d0 = dayStart(when ?? due ?? now), left = (d: number) => hrs.filter((h, i) => i % n === 0 && d + h * 3600_000 >= now).slice(0, MAX_OCC);
    const d = left(d0).length ? d0 : d0 + DAY, at = left(d); // nothing left today: tomorrow's
    return { list: at.map((h) => ({ notBefore: d + h * 3600_000, deadline: d + (h + n) * 3600_000 })), short: true };
  }
  const known = byDay(p) || p.FREQ === "MONTHLY" || p.FREQ === "YEARLY" || (p.FREQ === "WEEKLY" && Number(p.INTERVAL) > 1);
  if (known) {
    const { days, short } = ruleDays(p, dayStart(when ?? (p.FREQ === "MONTHLY" || p.FREQ === "YEARLY" ? due : undefined) ?? now), now);
    return {
      short,
      list: days.map((d) => {
        // A due time before the clock (or at midnight) means "by the end of that day".
        const end = due !== undefined && tod(due) > 0 && (when === undefined || tod(due) > tod(when)) ? d + tod(due) : addDays(d, 1);
        return { notBefore: when !== undefined ? d + tod(when) : Math.max(now, d), deadline: end };
      }),
    };
  }
  if (p.FREQ === "WEEKLY") {
    const n = Math.min(Number.isFinite(count) && count > 0 ? count : 1, 7);
    return { list: Array.from({ length: n }, () => ({ notBefore: when, deadline: due ?? dayStart(now) + 7 * DAY })) };
  }
  return { list: [{ notBefore: when, deadline: due }], short: true };
}

const at = (x: Task) => x.start ?? x.notBefore ?? x.deadline ?? 0;
const seriesKey = (x: Task) => x.seriesId ?? `${x.rrule}|${x.title}`; // older repeats have no id: rule and title
/** Items the planner and the narration count: a class or exam still running or ahead, anything else starting within the 30-day window. */
const inPlanWindow = (x: Task, now: number) => x.fixed ? (x.end ?? x.start ?? 0) > now && (x.start ?? 0) <= now + 30 * DAY
  : ((x.start ?? x.deadline ?? x.notBefore) ?? now) <= now + 30 * DAY;

/** Ids a scope pick covers. Series = same section (DLU lectures) or same rrule and title (user repeats);
 *  "following" is this one and later ones, "all" the whole series, "this" just itself. */
export function scopeIds(tasks: Task[], id: string, scope: "this" | "following" | "all"): string[] {
  const me = tasks.find((x) => x.id === id);
  const kin = (x: Task) => (me?.section ? x.section === me.section : (me?.rrule || me?.seriesId) ? seriesKey(x) === seriesKey(me) : me?.parentId ? x.parentId === me.parentId : false);
  const ids = !me || scope === "this" ? [id] : tasks.filter((x) => x.id === id || (kin(x) && !x.deletedAt && !x.doneAt && (scope === "all" || at(x) >= at(me)))).map((x) => x.id);
  // Last live sitting gone: the parent goes too (last, after its sittings), or the planner splits it again.
  if (me?.parentId && !ids.includes(me.parentId) && tasks.every((x) => x.parentId !== me.parentId || x.deletedAt || x.doneAt || ids.includes(x.id))) ids.push(me.parentId);
  return ids;
}

export async function loadGone(): Promise<Gone> {
  try { return { sections: {}, series: {}, ...JSON.parse((await store.kvGet("gone")) ?? "{}") }; } catch { return { sections: {}, series: {} }; }
}

/** Deletes a scope and tombstones the series so sync and top-up do not bring the rest back. One undo covers both. */
export function removeScope(id: string, scope: "this" | "following" | "all", now = Date.now()): Promise<Result> {
  // Reads and writes run inside the write queue: a task written meanwhile is seen, and no second write lands between the reads and the delete.
  return serial(async () => {
    const tasks = await store.allTasks();
    const me = tasks.find((x) => x.id === id);
    const raw = await store.kvGet("gone");
    if (me && scope !== "this" && (me.section || me.rrule || me.seriesId)) {
      const gone = await loadGone();
      const cut = scope === "all" ? 0 : at(me);
      if (me.section) gone.sections[me.section] = cut; else gone.series[seriesKey(me)] = cut;
      await store.kvSet("gone", JSON.stringify(gone));
    }
    // Freed time is pulled into by later tasks, only earlier; nothing else reshuffles under the user.
    const r = await transactNow(now, async (w) => { for (const target of scopeIds([...w.tasks.values()], id, scope)) await act(w, { op: "delete", target }); }, { cause: "delete", text: (_, w) => w.toast });
    return { ...r, undo: async () => { await store.kvSet("gone", raw ?? "{}"); await r.undo(); } };
  });
}

/** "từ tuần sau gym chuyển sang T3, T5": the series stops at `from` (tombstoned there, as removeScope "following") and a new one goes on
 *  from that day on the new rule, with the old one's name, length, parts of the day, place and note. One undo covers both. */
export function reshapeSeries(id: string, from: number, rrule: string, now = Date.now()): Promise<Result> {
  return serial(async () => {
    const tasks = await store.allTasks();
    const me = tasks.find((x) => x.id === id);
    const raw = await store.kvGet("gone");
    if (!me || me.section || me.source === "dlu" || me.parentId) throw new Error("not a user series");
    if (me.rrule) { // a task that does not repeat yet is its own first day: nothing to stop
      const gone = await loadGone();
      gone.series[seriesKey(me)] = from;
      await store.kvSet("gone", JSON.stringify(gone));
    }
    const busy = me.fixed === "busy" && me.start !== undefined;
    const r = await transactNow(now, async (w) => {
      for (const x of [...w.tasks.values()]) if (((x.rrule && seriesKey(x) === seriesKey(me)) || x.id === me.id) && !x.deletedAt && !x.doneAt && at(x) >= from) await act(w, { op: "delete", target: x.id });
      // a busy block keeps its clock on its new days; a flexible one starts its days at `from`
      const start = busy ? dayStart(from) + (me.start! - dayStart(me.start!)) : Math.max(from, now);
      await act(w, { op: "create", title: me.title, kind: me.kind, effortMinutes: me.effort, tods: me.tods, location: me.location, note: me.note, repeat: rrule,
        ...(busy ? { fixed: "busy" as const, when: new Date(start).toISOString() } : { notBefore: new Date(start).toISOString() }) });
      w.toast = t("seriesDays", { title: me.title, days: rrule.match(/BYDAY=([A-Z,]+)/)?.[1]?.split(",").map((d) => ({ MO: "T2", TU: "T3", WE: "T4", TH: "T5", FR: "T6", SA: "T7", SU: "CN" })[d] ?? d).join(", ") ?? "" });
    }, { cause: "user-task", text: (_, w) => w.toast });
    return { ...r, undo: async () => { await store.kvSet("gone", raw ?? "{}"); await r.undo(); } };
  });
}

/** Occurrences a live user series is missing so it reaches 35 days ahead, as it was made: the rule's own days (BYDAY, INTERVAL, COUNT as a total, UNTIL),
 *  or `COUNT` per week for a plain weekly "n lần mỗi tuần". */
function missing(tasks: Task[], gone: Gone, now: number): Task[] {
  const horizon = now + 35 * DAY;
  const series = new Map<string, Task[]>();
  for (const x of tasks) if (x.source === "user" && x.rrule && !x.parentId) { const k = seriesKey(x), xs = series.get(k); if (xs) xs.push(x); else series.set(k, [x]); }
  const out: Task[] = [];
  for (const [key, xs] of series) {
    const last = xs.reduce((a, b) => (at(b) > at(a) ? b : a));
    const p = rule(last.rrule!);
    const cut = gone.series[key];
    if (!xs.some((x) => !x.deletedAt) || cut === 0) continue;
    const fx = last.fixed === "busy" && last.start !== undefined, len = (last.end ?? 0) - (last.start ?? 0);
    // a fixed block keeps its clock: the new day gets start and end, or the planner drops it
    // a title changed on one occurrence only stays on it; a note set on all of them carries on
    const base = xs.filter((x) => !x.userEdited?.includes("title")).reduce<Task | undefined>((a, b) => (!a || at(b) > at(a) ? b : a), undefined) ?? last;
    const note = xs.every((x) => x.note === last.note) ? last.note : undefined;
    const copy = (o: { notBefore?: number; deadline?: number }): Task => ({
      ...last, ...o, title: base.title, id: uid(), start: undefined, end: undefined, doneAt: undefined, deletedAt: undefined, userEdited: undefined, note, createdAt: now,
      ...(fx ? { start: o.notBefore, end: o.notBefore! + len, notBefore: undefined, deadline: undefined } : {}),
    });
    if (byDay(p) || (p.FREQ === "WEEKLY" && Number(p.INTERVAL) > 1)) {
      const dayOf = (x: Task) => dayStart(fx ? x.start ?? 0 : (x.deadline ?? 0) - 1), have = new Set(xs.map(dayOf));
      const clock = fx ? tod(last.start!) : last.notBefore !== undefined && tod(last.notBefore) ? tod(last.notBefore) : undefined;
      const due = last.deadline !== undefined && tod(last.deadline) ? tod(last.deadline) : undefined;
      // The first occurrence anchors INTERVAL and COUNT, as it did when the series was made.
      for (const d of ruleDays(p, Math.min(...xs.map(dayOf)), now, horizon).days) {
        const x = copy({ notBefore: clock !== undefined ? d + clock : Math.max(now, d), deadline: due !== undefined ? d + due : addDays(d, 1) });
        if (!have.has(d) && (cut === undefined || d < cut) && (fx || !dayGone(x, now))) out.push(x);
      }
    } else if (p.FREQ === "WEEKLY") {
      const n = Math.min(Number(p.COUNT) > 0 ? Number(p.COUNT) : 1, 7);
      const newest = Math.max(...xs.map((x) => (fx ? x.start : x.deadline) ?? 0));
      for (let d = newest + 7 * DAY; d <= horizon; d += 7 * DAY) {
        if (d > now && (cut === undefined || d - 7 * DAY < cut)) for (let i = 0; i < n; i++) out.push(copy({ notBefore: fx ? d : d - 7 * DAY, deadline: d }));
      }
    }
  }
  return out;
}

/** Keeps live repeating series 35 days ahead (a foreground hook); replans only when something was added. */
// Read inside the write queue: two at once (app focus and resume both fire it) each saw the series short and both added copies.
export function topUp(now = Date.now()): Promise<Result | undefined> {
  return serial(async () => {
    // older repeats get their series id once, before a rename of one occurrence splits them off
    const tasks = await store.allTasks(), ids = new Map<string, string>();
    const old = tasks.filter((x) => x.source === "user" && x.rrule && !x.parentId && !x.seriesId);
    for (const x of old) if (!ids.has(seriesKey(x))) ids.set(seriesKey(x), uid());
    const gone = await loadGone();
    if (old.length) {
      for (const [key, id] of ids) if (key in gone.series) gone.series[id] = gone.series[key]; // a deleted stretch stays deleted under the new key
      await store.kvSet("gone", JSON.stringify(gone));
      await store.putTasks(old.map((x) => Object.assign(x, { seriesId: ids.get(seriesKey(x)) })));
    }
    const add = missing(tasks, gone, now);
    return add.length ? transactNow(now, (w) => { for (const x of add) w.tasks.set(x.id, x); }, { self: false, cause: "create", veil: false, plan: { only: add.map((x) => x.id) } }).then(quiet) : undefined;
  });
}

// Zen rule weights are mined from the whole history, so they are worked out once a day, not on every plan.
let zenCache: { day: number; zen: Partial<Record<ZenRule, number>> } | undefined;
async function planExtras(tasks: Task[], events: TaskEvent[], now: number): Promise<Pick<Opts, "areas" | "zen">> {
  try {
    const areas = await loadAreas();
    const day = dayStart(now);
    if (zenCache?.day !== day) zenCache = { day, zen: zenWeights(tasks, events, now, await loadZenModes(), areas) };
    return { areas, zen: zenCache.zen };
  } catch { return {}; } // a bad kv value must never stop a plan
}

/** Resolves an id the model gave; a split parent resolves to its sittings. */
function targets(w: Work, id?: string, whole = false): Task[] {
  const task = id ? w.tasks.get(id) : undefined;
  if (!task) return [];
  const kids = [...w.tasks.values()].filter((c) => c.parentId === task.id && !c.doneAt && !c.deletedAt);
  return kids.length ? (whole ? [task, ...kids] : kids) : [task]; // whole: a name, place, note or kind is the task's and every sitting's
}


// A name, place or note changed on one of a series (a repeat, a timetable section, sittings) reaches every other one when they all
// still had the same value: one that was renamed on its own keeps its own, and so does the field.
function seriesWide(w: Work, a: Action, own: Task[]): [Task, Action][] {
  const me = a.target ? w.tasks.get(a.target) : undefined;
  if (!me || (a.title === undefined && a.location === undefined && a.note === undefined)) return [];
  const ids = new Set(scopeIds([...w.tasks.values()], me.id, "all"));
  if (me.parentId) ids.add(me.parentId);
  const kin = [...ids].map((id) => w.tasks.get(id)!).filter((x) => x && !x.deletedAt && !own.includes(x));
  if (!kin.length) return [];
  const same = (f: (x: Task) => unknown) => [...own, ...kin].every((x) => f(x) === f(me));
  const b: Action = { op: "edit", target: a.target };
  // A sitting of a split task may take its own name ("Viết báo cáo: phần mở đầu"); a repeat or timetable section renames them all.
  if (a.title && !me.parentId && same((x) => x.title)) b.title = a.title;
  if (a.location !== undefined && same((x) => x.location ?? "")) b.location = a.location;
  if (a.note !== undefined && same((x) => x.note ?? "")) b.note = a.note;
  return b.title !== undefined || b.location !== undefined || b.note !== undefined ? kin.map((x) => [x, b]) : [];
}

function pushRule(w: Work, r: Omit<Rule, "id" | "at">) {
  w.model = { ...w.model, rules: [...(w.model.rules ?? []), { ...r, id: uid(), at: w.now }] };
  w.toast = t("ruleKept", { text: r.text });
}

async function act(w: Work, a: Action, refs = new Map<string, string>()) {
  const { now } = w;
  if (a.op === "create") {
    const title = a.title?.trim();
    if (!title) return;
    // a repeat with no said clock is flexible: its default 09:00 `when` is no start, the day's own start is (notBefore)
    const when = a.repeat && !a.fixed ? ms(a.notBefore) ?? ms(a.when) : ms(a.when) ?? ms(a.notBefore);
    if (a.repeat) {
      const gone = await loadGone();
      if (delete gone.series[`${a.repeat}|${title}`]) await store.kvSet("gone", JSON.stringify(gone)); // a fresh series replaces the deleted one
    }
    // A weekday said for a series ("hằng tuần"): every open member's rule takes it, and only that weekday's occurrences are made.
    const members = a.repeat && a.seriesId ? [...w.tasks.values()].filter((x) => x.seriesId === a.seriesId && x.rrule && !x.deletedAt && !x.doneAt && !x.parentId) : [];
    let rrule = a.repeat;
    if (members.length) {
      rrule = withDay(members[0].rrule!, a.repeat!);
      if (rrule === members[0].rrule) { w.toast = t("added", { title }); return; }
      for (const m of members) w.tasks.set(m.id, { ...m, rrule });
    }
    // Saying the same repeat twice (voice then typed, alt chip) must not make a second copy: it could never be deleted as one series.
    const clock = (x: { start?: number }) => (x.start === undefined ? -1 : new Date(x.start).getHours() * 60 + new Date(x.start).getMinutes());
    if (a.repeat && [...w.tasks.values()].some((x) => x.rrule === a.repeat && !x.deletedAt && !x.doneAt && x.title.toLowerCase() === title.toLowerCase() && JSON.stringify(x.tods ?? []) === JSON.stringify(a.tods ?? []) && clock(x) === (a.fixed && when !== undefined ? clock({ start: when }) : -1))) { w.toast = t("added", { title }); return; }
    const occ = occurrences(a.repeat, now, when, ms(a.deadline));
    if (occ.short) w.short = true;
    const vec = contextVec(title, a.note);
    // A kind the user corrected on a title that reads alike wins.
    const near = [...w.tasks.values()].filter((x) => x.vec && x.userEdited?.includes("kind")).map((x) => ({ c: cosine(vec, x.vec!), k: x.kind })).filter((n) => n.c > 0.6).sort((p, q) => q.c - p.c)[0];
    const fixed = a.fixed && when !== undefined ? a.fixed : undefined;
    // a repeat's said window is its parts of the day (tods), which every occurrence keeps; a day's notAfter would hold only the first
    const notAfter = a.repeat ? undefined : ms(a.notAfter);
    const seriesId = a.seriesId ?? (a.repeat ? uid() : undefined); // a one-off session carries its series' id, with no rule
    // an order: the predecessor is a ref of this batch (its id is set up front) or an existing task; an anchor that is a task id is the exam it prepares
    const after = a.after && (refs.get(a.after) ?? (w.tasks.get(a.after) && !w.tasks.get(a.after)!.deletedAt ? a.after : undefined));
    const anc = a.anchor ? w.tasks.get(a.anchor) : undefined, forId = anc && !anc.deletedAt && (anc.fixed === "exam" || anc.id.startsWith("dlu:lms:")) ? anc.id : undefined; // an exam or an LMS assignment id (the sizer's anchor is a date)
    let own = a.ref ? refs.get(a.ref) : undefined; // the first occurrence takes the id the batch gave its ref
    for (const o of occ.list) {
      if (!fixed && dayGone({ rrule: a.repeat, deadline: o.deadline, tods: a.tods, effort: a.effortMinutes ?? 0 } as Task, now)) continue; // today's part already gone: from the next day
      const task: Task = {
        id: own ?? uid(), title, vec, kind: near?.k ?? a.kind ?? "other", source: "user", effort: a.effortMinutes ?? 0, createdAt: now,
        deadline: o.deadline, notBefore: o.notBefore, rrule, ...(seriesId ? { seriesId } : {}), ...(a.location ? { location: a.location } : {}), ...(a.note ? { note: a.note } : {}), ...(notAfter !== undefined ? { notAfter } : {}), ...(a.tods?.length ? { tods: a.tods } : {}),
        ...(a.maxSitting ? { maxSitting: a.maxSitting } : {}), ...(a.effortGuessed ? { effortGuessed: true } : {}), ...(a.effortGuessed && a.cls ? { cls: a.cls, guessMin: a.guessMin } : {}),
        ...(a.repairs?.length ? { repairs: a.repairs } : {}),
        ...(after ? { after: [after] } : {}), ...(forId ? { forId } : {}),
      };
      own = undefined;
      if (fixed && o.notBefore !== undefined) { // an exact said time is a busy block, not a plan
        task.effort = effort(task, w.model);
        Object.assign(task, { fixed, start: o.notBefore, end: o.notBefore + task.effort * 60_000, notBefore: undefined, deadline: undefined, notAfter: undefined, tods: undefined });
      }
      w.tasks.set(task.id, task);
    }
    w.toast = t("added", { title });
    return;
  }
  const whole = a.op === "edit" && a.when === undefined && a.deadline === undefined && !a.effortMinutes;
  const all = targets(w, a.target, whole), lead = [...all].sort((x, y) => (x.start ?? Infinity) - (y.start ?? Infinity))[0];
  let taughtNlu = false;
  for (const [tk, b] of [...all.map((x): [Task, Action] => [x, a]), ...(whole ? seriesWide(w, a, all) : [])]) {
    a = b; // the rest of a series takes only the fields it shared (seriesWide)
    if (a.op === "done") {
      if (tk.doneAt) continue; // a second tap (card, row, widget) must not log a second done
      const next = { ...tk, doneAt: now, misses: undefined };
      w.tasks.set(tk.id, next);
      w.log("done", next);
      for (const c of [...w.tasks.values()]) if (c.parentId === tk.id && !c.doneAt && !c.deletedAt) w.tasks.set(c.id, { ...c, doneAt: now }); // the whole task done: its sittings too
      const p = tk.parentId && w.tasks.get(tk.parentId);
      if (p && ![...w.tasks.values()].some((c) => c.parentId === p.id && !c.doneAt && !c.deletedAt)) w.tasks.set(p.id, { ...p, doneAt: now });
      w.toast = t("done");
    } else if (a.op === "delete") {
      const gone = (x: Task) => w.tasks.set(x.id, { ...x, deletedAt: now, userEdited: [...new Set([...(x.userEdited ?? []), "deleted"])] });
      if (!tk.deletedAt) { gone(tk); w.log("delete", tk); }
      // The last live sitting gone: its parent goes too, or the next replan splits it again.
      const p = tk.parentId && w.tasks.get(tk.parentId);
      if (p && !p.deletedAt && ![...w.tasks.values()].some((c) => c.parentId === p.id && !c.doneAt && !c.deletedAt)) gone(p);
      w.toast = t("deleted", { title: tk.title });
    } else if (a.op === "edit") {
      if (tk.deletedAt) continue; // a screen saving as it closes after a delete must not touch the deleted task (Undo skips a changed one)
      const when = ms(a.when);
      const edited = new Set(tk.userEdited);
      const next: Task = { ...tk };
      if (a.title) { next.title = a.title; edited.add("title"); w.toast = t("renamed", { title: a.title }); }
      if (a.effortMinutes) { next.effort = a.effortMinutes; edited.add("effort"); next.effortGuessed = undefined; if (!a.title) w.toast = t("resized", { title: tk.title }); } // said now, no longer a guess
      // A length said alone ("90 phút") stretches the block it already has from its start; with a new time the `when` branch below sets the end.
      if (a.effortMinutes && a.when === undefined && next.start !== undefined && next.end !== undefined && !next.fixed) next.end = next.start + a.effortMinutes * 60_000;
      if (a.kind) { next.kind = a.kind as Kind; edited.add("kind"); if (!a.title && !a.effortMinutes) { w.toast = t("kindSet", { k: kindW(a.kind as Kind) }); w.only = [...(w.only ?? []), tk.id]; } } // a type alone re-places this task, not the calendar
      // The type menu's "Bận": a placed plan of the user's becomes a fixed block at its time; a busy block of the user's goes back to plain work there.
      if (a.fixed === "busy" && !tk.fixed && tk.source !== "dlu" && tk.start !== undefined && tk.end !== undefined) { next.fixed = "busy"; next.pinned = undefined; next.holdUntil = undefined; edited.add("start"); w.timed.add(tk.id); w.toast = t("madeBusy", { title: tk.title }); }
      if (a.free && tk.fixed === "busy" && tk.source !== "dlu") { next.fixed = undefined; next.pinned = true; edited.add("start"); w.timed.add(tk.id); w.toast = t("madeFree", { title: tk.title }); }
      if (a.location !== undefined) { next.location = a.location || undefined; edited.add("location"); } // "" clears it
      if (a.deadline === "") { next.deadline = undefined; edited.add("deadline"); }
      if (a.note !== undefined) { next.note = a.note; edited.add("note"); }
      if (a.reopen && next.doneAt) {
        next.doneAt = undefined;
        const p = tk.parentId && w.tasks.get(tk.parentId);
        if (p && p.doneAt) w.tasks.set(p.id, { ...p, doneAt: undefined }); // a sitting open again: its task is not done either
        w.toast = t("reopened", { title: tk.title });
      }
      const dl = ms(a.deadline);
      if (dl) { next.deadline = dl; edited.add("deadline"); }
      const pick = a.anchor ? w.tasks.get(a.anchor) : undefined;
      if (pick && (pick.fixed === "exam" || pick.id.startsWith("dlu:lms:"))) next.forId = pick.id; // the anchor picker: prep for that exam or LMS assignment
      // a time the user sets wins over the parts of the day it was said in
      if (when !== undefined) { next.tods = undefined; next.notAfter = undefined; next.userDay = undefined; } // a clock set by hand ends any window a drop or a said part left
      if (when !== undefined && tk !== lead) {
        // A split task moved as a whole: its first open sitting takes the time, the rest are planned after it, not stacked on it.
        Object.assign(next, { start: undefined, end: undefined, pinned: false, notBefore: when + (lead.effort || 30) * 60_000 });
        edited.delete("start");
      } else if (when !== undefined) {
        next.notBefore = when;
        next.start = when;
        w.timed.add(tk.id);
        // A time you set is a preference, not a pin: it holds until its day ends (or its start passes), then the planner may move it. Only "Đừng dời" pins.
        next.holdUntil = addDays(dayStart(when), 1);
        edited.add("start");
        next.end = when + (next.effort || 30) * 60_000; // next.effort: the length may be edited in the same action
        // From where it was before the wheel's held values (a.from), else a settled move would teach from its own new time.
        const from = a.from?.start !== undefined ? a.from : { start: tk.start, end: tk.end };
        // Another day at the same time of day is a change of day, not of time; under 30p is a nudge, not a lesson: neither is learned from.
        const sameClock = from.start !== undefined && hm(from.start) === hm(when);
        const nudge = from.start !== undefined && Math.abs(when - from.start) < 30 * 60_000;
        if (from.start !== undefined && from.start !== when && !sameClock && !nudge) {
          w.log("drag", tk, { fromStart: from.start, fromEnd: from.end, toStart: when });
          // Only a move across parts says "avoid": inside one part (20h to 21h) it is logistics, so no line and no lesson on the part (policy learn).
          if (partIdx(new Date(from.start).getHours()) !== partIdx(new Date(when).getHours())) w.sub = t("learnedShift", { to: partAt(new Date(when).getHours()), from: partAt(new Date(from.start).getHours()) });
        }
        if (!(a.effortMinutes && (from.start ?? tk.start) === when)) w.toast = t("moved", { title: next.title, time: at12(when, now) }); // a length changed on the same start keeps "resized"; one line for a move, a day change or a put-back alike
      }
      if (a.title || a.note !== undefined) next.vec = contextVec(next.title, next.note);
      next.userEdited = [...edited];
      w.tasks.set(tk.id, next);
      w.log("edit", next);
      if (!w.quiet && !taughtNlu && tk.source === "user") {
        taughtNlu = true;
        let taught: "learnTitle" | "learnLength" | "learnDue" | "learnPlace" | "learnKind" | undefined;
        const root = tk.parentId ? w.tasks.get(tk.parentId) ?? tk : tk;
        const ctx = { id: root.id, title: next.title, note: next.note, cls: next.cls ?? root.cls, kind: next.kind, guessMin: root.guessMin };
        if (a.title && a.title.trim() && a.title.trim() !== tk.title) {
          learnTitle(w.nlu(), tk.title, a.title.trim(), root.repairs, now); taught = "learnTitle";
          refreshSampleContext(w.nlu(), root.id, next.title, next.note, now);
        } else if (a.note !== undefined && a.note !== (tk.note ?? "")) {
          refreshSampleContext(w.nlu(), root.id, next.title, next.note, now);
        }
        if (a.effortMinutes && a.effortMinutes !== tk.effort) {
          const total = tk.parentId
            ? [...w.tasks.values()].filter((c) => c.parentId === tk.parentId && !c.deletedAt).reduce((s, c) => s + (c.id === tk.id ? a.effortMinutes! : c.effort), 0)
            : a.effortMinutes;
          learnDuration(w.nlu(), ctx, total, tk.parentId ? a.effortMinutes : next.maxSitting, now); taught = "learnLength";
        }
        if (a.deadline === "" && root.deadline !== undefined) {
          learnDeadline(w.nlu(), ctx, null, now); taught = "learnDue";
        } else if (dl && dl !== root.deadline) {
          const base = root.notBefore && root.notBefore > root.createdAt ? root.notBefore : root.createdAt;
          learnDeadline(w.nlu(), ctx, Math.max(0.5, (dl - base) / DAY), now); taught = "learnDue";
        }
        if (a.location !== undefined && (a.location.trim() || undefined) !== root.location) {
          learnLocation(w.nlu(), ctx, a.location.trim() || null, root.location, now); taught = "learnPlace";
        }
        if (a.kind && a.kind !== root.kind) {
          learnKind(w.nlu(), ctx, a.kind as Kind, now); taught = "learnKind";
        }
        // Say it: a correction is a lesson, not just "updated to X" (a sub already set by a move's own learning stays).
        if (taught) w.sub ??= t(taught);
      }
    }
  }
}

/** A task's stored content, comparable across a store round trip (key order, null vs undefined, the vector's typed array). */
const canon = (x: Task) => JSON.stringify(Object.keys(x).filter((k) => k !== "vec" && x[k as keyof Task] != null).sort().map((k) => [k, x[k as keyof Task]]));

// Every task write is read-modify-write of the whole store, so they run one at a time or the later one wipes the earlier.
let chain: Promise<unknown> = Promise.resolve();
export const serial = <T>(fn: () => Promise<T>): Promise<T> => { const r = chain.then(fn); chain = r.catch(() => {}); return r; };

/** A flexible task still waiting for a time (not a split parent, whose sittings hold the time): any freed time should take it. */
export const waiting = (all: Task[], now = Date.now()) => {
  const parents = new Set(all.filter((c) => c.parentId && !c.deletedAt).map((c) => c.parentId));
  // a repeat's gone day stays missed (the planner skips it), so it is not waiting; nor is one whose window already closed, or one starting past the 7-day horizon (place.ts cells: 30 days for a dlu, a prep or a day picked by hand)
  return all.filter((x) => !x.fixed && !x.doneAt && !x.deletedAt && x.start === undefined && !parents.has(x.id) && !(x.rrule && (x.deadline ?? x.notAfter ?? Infinity) <= now)
    && (x.deadline ?? x.notAfter ?? Infinity) > now && (x.notBefore ?? now) < now + (x.source === "dlu" || x.forId !== undefined || x.userDay ? 30 : 7) * DAY);
};

/** A change's wavefront. Ring 0: what overlaps it or sits within 90 min of it (halo, batching and "after" couple neighbours), in its own days;
 *  ring 1 widens by a day, ring 2 by three. What waits for a time is always in. undefined: that is most of the calendar anyway (plan it whole). */
export type Span = { start: number; end: number };
export const RINGS = 3;
export const REACH = [0, 1, 3], NEAR = 90 * 60_000;
export function rippleScope(all: Task[], spans: Span[], ids: string[], ring: number, now = Date.now()): { ids: string[]; win: Win } | undefined {
  const flex = all.filter((x) => !x.fixed && !x.doneAt && !x.deletedAt && x.start !== undefined && x.end !== undefined && x.end > now);
  const live = spans.filter((b) => b.end > now);
  const reach = REACH[Math.min(ring, REACH.length - 1)] * DAY;
  const lo = live.length ? Math.min(...live.map((b) => b.start)) : now, hi = live.length ? Math.max(...live.map((b) => b.end)) : now;
  const near = (x: Task) => live.some((b) => x.start! < b.end + NEAR + reach && b.start - NEAR - reach < x.end!);
  const scope = new Set(flex.filter(near).map((x) => x.id).concat(ids, waiting(all, now).map((x) => x.id)));
  if (flex.length && scope.size > 0.6 * flex.length) return undefined;
  return { ids: [...scope], win: { from: dayStart(lo - reach), to: dayStart(hi + reach) + DAY } };
}

/** A transaction's options. `cause` plans (none plans nothing); `dry` plans but writes nothing; `self`: moves are the user's own. */
type TxOpts = { ripple?: { spans: Span[]; ids: string[] } /* what the change touched: plan its wavefront, widening only while the audit finds a bad slot */; cause?: Cause; self?: boolean; quiet?: boolean; veil?: boolean /* false: plans silently (a series topped up in the background) */; dry?: boolean; fill?: boolean; plan?: Opts; text?: (d: Diff | undefined, w: Work) => string | undefined };

/** Runs one mutation, optionally replans, mirrors to the calendar and persists. One call is one undo group. */
function transact(now: number, mutate: (w: Work) => Promise<void> | void, o: TxOpts = {}): Promise<Result> {
  return serial(() => transactNow(now, mutate, o));
}

// Replans running now: the Thinking veil shows while any is (a plan blocks the JS thread, so it is shown before the plan starts).
let thinkN = 0;
const thinkSubs = new Set<() => void>();
const thinkBy = (d: number) => {
  thinkN += d; thinkSubs.forEach((f) => f());
  // the stage lines go with the veil (a beat later: the shuffle that follows a plan holds it again and continues the same lines)
  if (thinkN === 0) setTimeout(() => { if (thinkN === 0 && narrated.length) narration.set([]); }, 60);
};
export const thinking = { get: () => thinkN > 0, sub: (f: () => void) => { thinkSubs.add(f); return () => void thinkSubs.delete(f); } };
/** Hold the veil from a plan to its last step line (counted, so holds nest). */
export const thinkHold = (on: boolean) => thinkBy(on ? 1 : -1);
// The narrated step lines Thinking draws over the veil; empty: just "Đang sắp xếp".
let narrated: string[] = [];
const narrSubs = new Set<() => void>();
export const narration = { get: () => narrated, set: (l: string[]) => { narrated = l; narrSubs.forEach((f) => f()); }, sub: (f: () => void) => { narrSubs.add(f); return () => void narrSubs.delete(f); } };

async function transactNow(now: number, mutate: (w: Work) => Promise<void> | void, o: TxOpts = {}): Promise<Result> {
  const mark = { on: false };
  try { return await transactRun(now, mutate, o, mark); } finally { if (mark.on) thinkBy(-1); }
}

async function transactRun(now: number, mutate: (w: Work) => Promise<void> | void, o: TxOpts, mark: { on: boolean }): Promise<Result> {
  const model0 = await store.loadModel(now);
  const before = new Map((await store.allTasks()).map((x) => [x.id, x]));
  const nlu0 = o.quiet ? null : await store.kvGet(NLU_KEY);
  let nluState: NluLearned | undefined;
  const w: Work = {
    timed: new Set(), tasks: new Map(before), model: model0, events: [], moves: [], now, quiet: o.quiet,
    nlu() {
      w.nluDirty = true;
      return (nluState ??= parseNluLearned(nlu0, now));
    },
    log(type, task, data) {
      if (o.quiet) return; // a value held mid-edit: the edit that settles it is the one worth learning from
      const ev: TaskEvent = { id: uid(), taskId: task.id, type, at: now, data };
      w.events.push(ev);
      stat(w.model, ev, task);
      // a tick learns the rest it took after a lecture or exam: the day's class ends come from the same tasks (see learn)
      const classEnds = type !== "done" ? [] : [...w.tasks.values()].filter((x) => (x.fixed === "lecture" || x.fixed === "exam") && x.end !== undefined).map((x) => x.end!);
      w.model = learn(w.model, ev, task, false, classEnds);
    },
  };
  const kv0 = { moves: await store.kvGet("moves"), warn: await store.kvGet("warn") };
  await mutate(w);
  const learned = w.model.hypNow; // read before the plan: a drag across parts that the learning just gave a hypothesis

  let diff: Diff | undefined;
  // Times set by hand in this transaction (a held wheel value was saved before, so `before` already has it: this is how we know).
  const dragged = new Set(w.events.filter((e) => e.type === "drag").map((e) => e.taskId));
  const handSet = new Set([...dragged, ...w.timed]); // a time set on a task that had none is set as much as a dragged one: it knocks older hand-set tasks and can clash with a class
  const span = (x: Task) => !x.doneAt && !x.deletedAt && x.start !== undefined && x.end !== undefined;
  const set = [...handSet].map((id) => w.tasks.get(id)!).filter((x) => x && span(x));
  // A time set wholly in the past is kept as set (pinned, as any set time) and planned around by no one: nothing new is planned for it. Part after now replans.
  const past = set.length === handSet.size && set.length > 0 && set.every((x) => x.end! <= now) && ![...w.tasks.keys()].some((id) => !before.has(id));
  // "pull": time was freed (a done, a delete, a dropped sitting). Later pieces may take it, earlier only; the rest of the calendar holds.
  // Every freed stretch still ahead (a series deleted whole frees many, an early finish frees from now) may take later pieces, earlier only.
  const pullCause = o.cause === "early-done" || o.cause === "delete"; // time freed: planning only when a piece can take it
  let pullGaps: { from: number; to: number }[] = [];
  if (pullCause) {
    const freed = [...w.tasks.values()].filter((x) => { const b = before.get(x.id); return !!b && b.start !== undefined && b.end !== undefined && !b.doneAt && !b.deletedAt && (!!x.doneAt || !!x.deletedAt) && b.end > now; }).map((x) => before.get(x.id)!).sort((a, b) => a.start! - b.start!);
    pullGaps = freed.map((b) => ({ from: Math.max(now, b.start!), to: b.end! }));
  }
  // Only when a piece could take it: flexible, not held by hand (a hold that ran out is a preference), and starting after the gap. Otherwise nothing is planned at all.
  const can = (x: Task, from: number) => !x.fixed && !x.doneAt && !x.deletedAt && !x.pinned && !holding(x, now) && !(x.userEdited?.includes("start") && x.holdUntil === undefined) && (x.start === undefined || x.start > from);
  const pullGaps0 = pullGaps.length > 0; // a done that frees nothing ahead (a past block ticked) plans nothing: no veil, no replan
  pullGaps = pullGaps.filter((g) => g.to > g.from && [...w.tasks.values()].some((x) => can(x, g.from)));
  const hasPull = pullGaps.length > 0;
  const pulled: string[] = []; // placed earlier than before, or unscheduled before: the freed time took them
  // A pull that frees nothing ahead still places the tasks waiting for a time, and only those (placing them moves nothing placed).
  const waitIds = pullCause && !hasPull && !(o.cause === "early-done" && !pullGaps0) ? waiting([...w.tasks.values()], now).map((x) => x.id) : [];
  const waits = waitIds.length > 0;
  const clashes = set.flatMap((mine) => [...w.tasks.values()].filter((f) => f.fixed && f.id !== mine.id && span(f) && f.start! < mine.end! && mine.start! < f.end!).map((fixed) => ({ mine, fixed })));
  const cause = o.cause ?? (clashes.length ? "conflict" : undefined); // a time set over a fixed item plans even with no cause of its own
  // Place once: a new task, a done or a delete, or the clock's own placing only fill open time; a direct clash, a deadline or a kind change may still move what is placed
  const fillOnly = o.fill ?? (cause === "create" || cause === "early-done" || cause === "delete");
  let thinkAt: number | undefined; // when the veil rose: the writes wait until it has held a second
  if (((cause && !pullCause) || hasPull || waits) && (!past || hasPull || waits)) {
    // The newest time set by hand wins: an older hand-set flexible task under it gives way and is planned again (not one already running).
    for (const a of set) for (const x of [...w.tasks.values()]) {
      if (x.id === a.id || x.fixed || !span(x) || !(x.start! < a.end! && a.start! < x.end!)) continue;
      // A hand-set hold is as firm as a pin: it gives way too, and loses its hold so plan() moves it and records the Move cause.
      // A running flexible block keeps its time: it ends where the new one starts. It once lost its time to "be planned again",
      // and when the planner found no room it fell to "Chưa có giờ trống" for no reason the user could see.
      // Covered from before its start (a time dragged into the past), it cannot be cut short: then it is freed and planned again, as before.
      if (!x.pinned && !holding(x, now)) {
        if (x.start! <= now && now < x.end!) w.tasks.set(x.id, a.start! > x.start! ? { ...x, end: a.start!, effort: Math.max(5, Math.round((a.start! - x.start!) / 60_000)) } : { ...x, start: undefined, end: undefined });
        continue;
      }
      if (x.start! <= now) continue;
      w.tasks.set(x.id, { ...x, pinned: false, holdUntil: undefined, notBefore: x.notBefore === x.start ? undefined : x.notBefore, userEdited: x.userEdited?.filter((f) => f !== "start") });
    }
    // The slots the user just set tasks off: a flexible task is not knocked back into one (soft, see value.ts moveCost).
    const avoid = w.events.filter((e) => e.type === "drag" && e.data?.fromStart !== undefined && e.data?.fromEnd !== undefined).map((e) => ({ from: Number(e.data!.fromStart), to: Number(e.data!.fromEnd) }));
    // A light time edit (no class or exam under it) re-places only what its new slot displaces and what waits for a time: not the whole calendar.
    const light = cause === "time-edit" && !clashes.length && set.length > 0 && !w.only;
    // A due date that moved later (or was cleared, or not changed at all) adds no pressure: only those tasks are planned again, the rest of the calendar holds.
    const dl = cause === "deadline" && !o.dry && !clashes.length && !w.only ? [...w.tasks.values()].filter((x) => before.has(x.id) && before.get(x.id)!.deadline !== x.deadline) : undefined;
    const eased = !!dl && dl.every((x) => { const d0 = before.get(x.id)!.deadline; return d0 !== undefined && (x.deadline === undefined || x.deadline >= d0); });
    const only = w.only ?? (waits ? waitIds : eased ? dl!.map((x) => x.id).concat(waiting([...w.tasks.values()], now).map((x) => x.id)) : light ? [...w.tasks.values()].filter((x) => !set.some((a) => a.id === x.id) && !x.fixed && span(x) && set.some((a) => x.start! < a.end! && a.start! < x.end!)).map((x) => x.id).concat(waiting([...w.tasks.values()], now).map((x) => x.id)) : undefined);
    // Paced only where the veil can draw (a browser frame): under tests the plan runs at once.
    const paced = typeof requestAnimationFrame === "function" && !o.dry && o.veil !== false;
    const frame = () => (paced ? new Promise<void>((go) => requestAnimationFrame(() => setTimeout(go, 0))) : Promise.resolve());
    const step = () => (paced ? new Promise<void>((go) => setTimeout(go, 90)) : Promise.resolve());
    const say = (line: string) => { if (paced) narration.set([...narrated, line]); }; // one more line of what zen is doing, shown while the veil is up
    const own = (a: Task) => [a, before.get(a.id)].flatMap((x) => (x && span(x) ? [{ start: x.start!, end: x.end! }] : []));
    const ripple = o.ripple ?? (light ? { spans: set.flatMap(own), ids: [] as string[] } : eased ? { spans: dl!.flatMap(own), ids: dl!.map((x) => x.id) } : undefined);
    if (!o.dry && o.veil !== false) { // every real replan (create, edit, clash, new timetable, delete, early done) shows its steps; the veil draws before the plan holds the thread (no frame loop under tests)
      mark.on = true; thinkBy(1); thinkAt = Date.now();
      // What is really being done, one line each, so the wait is never empty. The solve that follows blocks the thread: its line is drawn first.
      const live = [...w.tasks.values()].filter((x) => !x.deletedAt && !x.doneAt && inPlanWindow(x, now));
      const fixedN = live.filter((x) => x.fixed).length, changed = [...w.tasks.values()].filter((x) => !before.has(x.id) || before.get(x.id)!.start !== x.start || before.get(x.id)!.deadline !== x.deadline || before.get(x.id)!.deletedAt !== x.deletedAt || before.get(x.id)!.doneAt !== x.doneAt);
      narration.set([t("thinkRead", { n: live.length - fixedN, f: fixedN })]); await frame();
      // Why it is planning at all, in the words of the cause: what was set, what clashes, what freed time.
      const c0 = changed[0], other = clashes[0]?.fixed.title;
      const why = cause === "conflict" && c0 && other ? t("thinkClash", { title: c0.title, other })
        : cause === "time-edit" && c0?.start !== undefined ? t("thinkTime", { title: c0.title, time: at12(c0.start, now) })
        : cause === "deadline" && c0 ? t("thinkDue", { title: c0.title })
        : cause === "create" && c0 ? t("thinkNew", { title: c0.title })
        : cause === "kind-change" && c0 ? t("thinkKind", { title: c0.title })
        : (cause === "early-done" || cause === "delete") && c0 ? t("thinkFree", { title: c0.title })
        : cause === "timetable" ? t("thinkSync", { n: Math.max(1, changed.length) })
        : changed.length === 1 ? t("thinkOne", { title: changed[0].title }) : t("thinkMany", { n: Math.max(1, changed.length) });
      say(why); await step();
      if (!ripple) { say(t("thinkSearch")); await step(); }
    }
    const extras = await planExtras([...w.tasks.values()], w.events, now); // the balance areas and the evidence-based rules: neutral until configured or proven
    // An elapsed task that is not done keeps its time: the planner never moves it by itself (day.tsx shows it under "Quá giờ").
    // Asked to move ("later"), it must reach the planner: left out, it kept its time and the toast blamed a full day that was empty.
    const elapsed = (x: Task) => x.id !== o.plan?.later && x.start !== undefined && x.end !== undefined && x.end + GRACE <= now && !x.doneAt && !x.deletedAt && !x.fixed;
    const runPlan = (extra: Opts = {}) => plan([...w.tasks.values()].filter((x) => !elapsed(x)), [], w.model, now, { ...extras, ...o.plan, avoid, ...(hasPull ? { pull: pullGaps } : {}), ...(only ? { only } : {}), ...(fillOnly ? { fill: true } : {}), ...extra });
    // The ripple: plan the change's own days first, then wider rings, until no piece it moved is worse off than its best slot anywhere (place.ts audit).
    let r: ReturnType<typeof runPlan> | undefined, rungs = 0, wide: string[] | undefined;
    if (ripple && !hasPull) {
      for (; rungs < RINGS && !r; rungs++) {
        const sc = rippleScope([...w.tasks.values()], ripple.spans, ripple.ids, rungs, now);
        if (!sc) break;
        wide = sc.ids;
        say(rungs === 0 ? t("thinkNear", { n: sc.ids.length, time: at12(ripple.spans[0]?.start ?? now, now) }) : t("thinkWiden", { k: REACH[rungs] })); await frame(); // drawn before the solve holds the thread
        const tried = runPlan({ only: sc.ids, window: sc.win, audit: true, must: ripple.ids });
        const a = tried.diff.audit;
        if (!a || (a.unplaced === 0 && a.worst <= RIPPLE.regret)) r = tried;
      }
      if (r) { say(t("thinkSettled")); await step(); } else { say(t("thinkTight")); await frame(); }
    }
    w.rung = r ? rungs : undefined;
    r ??= runPlan(!only && o.ripple && wide ? { only: wide } : {}); // every ring found a bad slot: the scoped plan, as before
    diff = r.diff;
    w.model = r.model;
    // What changed under the plan this time: new or moved fixed/pinned items, and new rules. A move's cause is the one over its old slot.
    const hit = [...w.tasks.values()].filter((x) => (x.fixed || x.pinned || holding(x, now)) && !x.deletedAt && x.start !== undefined && x.end !== undefined
      && (dragged.has(x.id) || before.get(x.id)?.start !== x.start || before.get(x.id)?.end !== x.end || !!before.get(x.id)?.deletedAt));
    const ids0 = new Set((model0.rules ?? []).map((x) => x.id)), rules = (w.model.rules ?? []).filter((x) => !ids0.has(x.id));
    const causeOf = (task: Task, a: number, b: number) => {
      const f = hit.find((x) => x.start! < b && x.end! > a);
      if (f) {
        const old = before.get(f.id);
        const key = f.source !== "dlu" ? "causeAt" : old && !old.deletedAt ? "causeMoved" : "causeNew";
        return t(key, { title: f.title, time: at12(f.start!, now) });
      }
      const par = task.parentId ? w.tasks.get(task.parentId) : undefined;
      for (const x of [task, par]) { // its own due date, or its parent's, changed in this transaction
        const old = x && before.get(x.id);
        if (x && old && old.deadline !== x.deadline && x.deadline !== undefined) return t("causeDue", { title: x.title, when: at12(x.deadline, now) });
      }
      const d = new Date(a), m0 = d.getHours() * 60 + d.getMinutes(), m1 = m0 + (b - a) / 60_000;
      const rl = rules.find((x) => (!x.days.length || x.days.includes(d.getDay())) && (!x.kinds.length || x.kinds.includes(task.kind)) && m0 < x.to && m1 > x.from);
      return rl && t("causeRule", { text: rl.text });
    };
    // A new sitting is made from its parent; the parent keeps no time of its own.
    const sitting = (id: string) => {
      const parent = w.tasks.get(diff!.split.find((s) => s.ids.includes(id))?.parentId ?? "");
      if (!parent) return;
      w.tasks.set(parent.id, { ...parent, start: undefined, end: undefined });
      return { ...parent, id, parentId: parent.id, userEdited: undefined, doneAt: undefined } as Task;
    };
    // Placement never writes over what the user owns: a done, deleted, or pinned-and-timed task.
    const owned = (x: Task) => !!x.doneAt || !!x.deletedAt || (!!x.pinned && x.start !== undefined);
    for (const u of diff.unplaced ?? []) {
      const old = w.tasks.get(u.id), task = old ?? sitting(u.id);
      // an already-unplaced task keeps its object: a plan that finds it still has no room changed nothing (no toast, no write)
      if (task && !owned(task) && !(old && task.start === undefined && task.end === undefined)) w.tasks.set(u.id, { ...task, start: undefined, end: undefined, effort: old ? task.effort : u.effort });
    }
    for (const pl of diff.placed) {
      const task = w.tasks.get(pl.id) ?? sitting(pl.id);
      if (!task || owned(task)) continue;
      const mis = missedReplan(task, pl, now), shrunk = mis?.effort !== undefined;
      w.tasks.set(pl.id, { ...task, start: pl.start, end: shrunk ? pl.start + mis.effort! * 60_000 : pl.end, effort: shrunk ? mis.effort! : Math.round((pl.end - pl.start) / 60_000), ...(mis ? { misses: mis.misses } : {}) });
      if (hasPull && (pl.from !== undefined ? pl.from > pl.start : before.get(pl.id)?.start !== pl.start)) pulled.push(pl.id); // a piece the model did not know has no `from`: pulled only if its start changed
      if (pl.from !== undefined && pl.from !== pl.start && !dragged.has(pl.id)) w.moves.push({ id: pl.id, title: task.title, from: pl.from, to: pl.start, why: pl.why, cause: causeOf(task, pl.from, pl.from + pl.end - pl.start), at: now, ...(o.self === false ? {} : { self: true }) });
      w.events.push({ id: uid(), taskId: pl.id, type: "placed", at: now, data: { policy: pl.policy, arm: pl.arm, x: pl.x } });
    }
    if (w.moves.some((m) => m.cause)) for (const m of w.moves) m.cause ??= t("causeKnock"); // moved to make room for a caused move
    if (pulled.length === 1) { const got = diff.placed.find((p) => p.id === pulled[0])!; w.sub = t("pulledIn", { title: w.tasks.get(got.id)!.title, part: partAt(new Date(got.start).getHours()) }); }
    else if (pulled.length > 1) w.sub = t("pulledInN", { n: pulled.length, part: partAt(new Date(diff.placed.find((p) => p.id === pulled[0])!.start).getHours()) });
  }

  // The veil holds a beat (0.4 s), so a quick plan never flickers it; shortcut: a plan longer than that runs unpaced.
  if (thinkAt !== undefined && typeof requestAnimationFrame === "function") { const left = thinkAt + 400 - Date.now(); if (left > 0) await new Promise<void>((go) => setTimeout(go, left)); }
  const changed = [...w.tasks.values()].filter((x) => before.get(x.id) !== x);
  const lost =(diff?.unplaced ?? []).map((u) => before.get(u.id)).filter((x): x is Task => !!x && x.start !== undefined && x.start > now);
  const extra = { moves: w.moves, clashes, lost };
  if (o.dry) return { toast: "", changed: false, undo: async () => {}, ...extra, warn: diff?.warn }; // a preview: nothing written
  await store.putTasks(changed);
  await store.putEvents(w.events);
  // a guessed length (per frame class) against what the user finished: its multiplier learns from it
  for (const e of w.events) {
    const x = w.tasks.get(e.taskId);
    // an exam's prep learns too (its length is the sizer's, not said); a sitting is measured against its own length, not the whole task's
    if (e.type === "done" && x?.cls && (x.effortGuessed || x.forId) && x.guessMin && x.start !== undefined && e.at >= x.start && e.at <= (x.end ?? x.start) + 30 * 60_000)
      await learnClass(x.cls, Math.min(240, Math.max(15, (e.at - x.start) / 60_000)) / (x.parentId && x.effort > 0 ? x.effort : x.guessMin));
  }
  let modelV: string | undefined; // the model this change wrote: undo restores it only while it is still the stored one
  if (w.model !== model0) { await store.saveModel(w.model); modelV = uid(); await store.kvSet("model.v", modelV); } // ~500 KB of JSON: not rewritten by a write that learned nothing (a held wheel value)
  let nluV: string | undefined;
  if (w.nluDirty && nluState) { await store.kvSet(NLU_KEY, JSON.stringify(nluState)); nluV = uid(); await store.kvSet("nlu.learn.v", nluV); }
  if (diff) { await store.kvSet("plannedAt", String(now)); await recordMoves(w.moves); await saveWarn(diff.warn ?? []); }

  const ins = diff?.insight;
  const insTitle = ins && fill(ins.template, ins.vars);
  const toast = o.text?.(diff, w) ?? insTitle ?? w.toast ?? t("nothing");
  // No room: a task with a shrink-to-fit length (its free time) or, with none at all, a split across days.
  const short = diff?.warn?.find((x) => x.free > 0 && x.free < x.need);
  const stuck = diff?.unplaced?.find((u) => w.tasks.get(u.id)?.title);
  const alt = short ? { id: short.id, title: short.title, minutes: short.free } : stuck ? { id: stuck.id, title: w.tasks.get(stuck.id)!.title, split: true } : undefined;
  // "Chỉ lần này": the time stays, the model goes back to what it was before this change and the hypothesis is switched off (never promoted).
  // Only while the stored model is still this change's, as undo; a later learning stays.
  const once = learned && modelV !== undefined ? () => serial(async () => {
    if ((await store.kvGet("model.v")) !== modelV) return;
    const m = { ...model0, hyps: (w.model.hyps ?? []).map((h) => ({ ...h })) };
    settleLearned(m, learned.kind, learned.part, "off");
    await store.saveModel(m);
  }) : undefined;
  return {
    once,
    toast,
    sub: [w.sub ?? (ins && toast === insTitle ? fill(ins.sub, ins.vars) : undefined), w.short ? t("repeatShort") : undefined].filter(Boolean).join(". ") || undefined,
    changed: changed.length > 0,
    steps: diff?.steps,
    warn: diff?.warn,
    moved: w.moves.length,
    alt,
    ...extra,
    undoable: true,
    undo: () => serial(async () => {
      // Only a task still as this change left it goes back: an edit made since (a rename between two picks, a later sync) stays.
      const now = new Map((await store.allTasks()).map((x) => [x.id, x]));
      const mine = changed.filter((x) => { const c = now.get(x.id); return !c || canon(c) === canon(x); });
      const gone = mine.filter((x) => !before.has(x.id));
      const restored = mine.filter((x) => before.has(x.id)).map((x) => before.get(x.id)!);
      await store.removeTasks(gone.map((x) => x.id));
      await store.putTasks(restored);
      await store.removeEvents(w.events.map((e) => e.id));
      await stats.forget(kv, w.events.map((e) => e.id));
      if (modelV !== undefined && (await store.kvGet("model.v")) === modelV) await store.saveModel(model0); // a later change learned since: its learning stays
      if (nluV !== undefined && (await store.kvGet("nlu.learn.v")) === nluV) await store.kvSet(NLU_KEY, nlu0 ?? "");
      for (const k of ["moves", "warn"] as const) await store.kvSet(k, kv0[k] ?? "[]");
    }),
  };
}

/** The cause a change plans under. A title or note alone plans nothing; a done or delete frees time, so only a task still without one may take it. */
function causeOf(actions: Action[]): Cause | undefined {
  const edits = actions.filter((a) => a.op === "edit");
  return actions.some((a) => a.op === "create") ? "create"
    : edits.some((a) => a.deadline !== undefined) ? "deadline"
    : edits.some((a) => a.when !== undefined || !!a.effortMinutes || a.fixed === "busy" || a.free) ? "time-edit"
    : edits.some((a) => a.kind) ? "kind-change"
    : actions.some((a) => a.op === "done") ? "early-done"
    : actions.some((a) => a.op === "delete") ? "delete" : undefined;
}

/** One spoken line: all actions, one plan, one undo. */
export function apply(actions: Action[], now = Date.now()): Promise<Result> {
  return transact(now, async (w) => { const refs = new Map(actions.flatMap((a) => (a.ref ? [[a.ref, uid()] as const] : []))); for (const a of actions) await act(w, a, refs); }, {
    cause: causeOf(actions),
    text: (d, w) => {
      const created = d?.placed.length && actions.some((a) => a.op === "create");
      if (created && d.placed.length > 1) {
        // Counts tasks, not sittings: the sub names the most-split one ("Bài luận chia 3 buổi"), else the days.
        const by = new Map<string, { title: string; n: number }>();
        for (const p of d.placed) { const x = w.tasks.get(p.id); const k = x?.parentId ?? p.id; const e = by.get(k) ?? { title: x?.title ?? "", n: 0 }; e.n++; by.set(k, e); }
        const top = [...by.values()].sort((a, b) => b.n - a.n)[0];
        w.sub = top.n >= 2 ? t("plannedSplit", { title: top.title, k: top.n }) : t("plannedSub", { d: new Set(d.placed.map((p) => dayStart(p.start))).size });
        return t("planned", { n: by.size });
      }
      return d?.insight ? fill(d.insight.template, d.insight.vars) : w.toast;
    },
  });
}

/** Where a list's creates would land: a dry plan, nothing written. The task each action's `ref` would become, with its start and end when placed. */
export async function previewCreates(actions: Action[], now = Date.now()): Promise<Map<string, Task>> {
  const box: { w?: Work; ids?: Map<string, string> } = {};
  await transact(now, async (w) => {
    const refs = new Map(actions.flatMap((a) => (a.ref ? [[a.ref, uid()] as const] : [])));
    for (const a of actions) await act(w, a, refs);
    box.w = w; box.ids = refs;
  }, { dry: true, cause: causeOf(actions) });
  return new Map([...box.ids!].flatMap(([ref, id]) => { const x = box.w!.tasks.get(id); return x ? [[ref, x] as const] : []; }));
}

export type LiveEdit = { when?: number; effortMinutes?: number; deadline?: number | "" };
export const toAction = (id: string, e: LiveEdit): Action => ({ op: "edit", target: id, ...(e.when !== undefined ? { when: new Date(e.when).toISOString() } : {}),
  ...(e.effortMinutes ? { effortMinutes: e.effortMinutes } : {}), ...(e.deadline !== undefined ? { deadline: e.deadline === "" ? "" : new Date(e.deadline).toISOString() } : {}) });
// One task's live edits (wheel turns): each value is saved at once with nothing else moved, so a force quit loses nothing.
// Once the edits rest for `rest` ms, one replan moves what the new value now clashes with. Edits within 30 s are one session:
// that replan first undoes the session's last one, so tasks knocked aside by a value passed over go back.
// shortcut: the undo skips tasks changed since (see canon), so a sync landing mid-session keeps its writes; fine for a wheel.
const sessions = new Map<string, { last?: Promise<Result | undefined>; at: number; from?: { start?: number; end?: number }; timer?: ReturnType<typeof setTimeout>; drop?: () => void }>();
/** Resolves with the replan's Result once the edits rest, or undefined when a later edit took over. */
export function liveEdit(id: string, e: LiveEdit, now = Date.now(), rest = 500): Promise<Result | undefined> {
  const ss = sessions.get(id) ?? { at: 0 };
  sessions.set(id, ss);
  if (now - ss.at >= 30_000) { ss.last = undefined; ss.from = undefined; } // a new session: its first held write records where the task was
  ss.at = now;
  clearTimeout(ss.timer);
  ss.drop?.();
  const held = transact(now, (w) => { const tk = w.tasks.get(id); ss.from ??= { start: tk?.start, end: tk?.end }; return act(w, toAction(id, e)); }, { quiet: true });
  return new Promise((done, fail) => {
    ss.drop = () => done(undefined);
    ss.timer = setTimeout(() => {
      ss.drop = undefined;
      const prev = ss.last;
      const r = held.then(() => (prev ?? Promise.resolve(undefined)).catch(() => undefined)).then(async (p) => { await p?.undo(); return apply([{ ...toAction(id, e), from: ss.from }], now); });
      ss.last = r.catch(() => undefined);
      r.then(done, fail);
    }, rest);
    held.catch(fail); // the held write itself failed: say so now
  });
}
/** What a value would do, with nothing written: the detail screen's line while its dial is open. */
export const preview = (id: string, e: LiveEdit, now = Date.now()) => transact(now, (w) => act(w, toAction(id, e)), { dry: true, cause: causeOf([toAction(id, e)]) });
/** Two hand-set tasks trade places: `a` takes the new slot, `b` takes the start `a` had. Nothing else is replanned (cause "time-edit" clears only what the trade itself displaces). */
export const swapTimes = (a: string, aStart: number, aMinutes: number, b: string, bStart: number, now = Date.now()) =>
  transact(now, async (w) => { await act(w, toAction(a, { when: aStart, effortMinutes: aMinutes })); await act(w, toAction(b, { when: bStart })); }, { cause: "time-edit", text: (_, w) => w.toast });
/** A start (and length) set on a wheel: liveEdit for a time. */
export const retime = (id: string, start: number, minutes?: number, now = Date.now(), rest?: number) => liveEdit(id, { when: start, effortMinutes: minutes }, now, rest);

export const swipeDone = (id: string, now = Date.now()) => transact(now, (w) => act(w, { op: "done", target: id }), { cause: "early-done", text: (_, w) => w.toast });
const DAY_END = 22 * 3600_000, DAY_FROM = 0; // flexible work runs to 22:00, with no start floor (place.ts awake)
/** The first start at or after `from`, on the 5-minute grid, where `len` fits clear of every open timed block and ends by 22:00 that day. */
export const firstFree = (all: Task[], id: string, from: number, len: number): number | undefined => {
  const busy = all.filter((x) => x.id !== id && !x.doneAt && !x.deletedAt && x.start !== undefined && x.end !== undefined && x.end > from).sort((a, b) => a.start! - b.start!);
  const grid = (v: number) => Math.ceil(v / 300_000) * 300_000;
  let s = Math.max(grid(from), dayStart(from) + DAY_FROM); // flexible work starts from midnight
  for (const b of busy) {
    if (s + len <= b.start!) break;
    if (b.end! > s) s = grid(b.end!);
  }
  return s + len <= dayStart(from) + DAY_END ? s : undefined;
};

/** Put off ("later", "Dừng"): never sooner than this. 15 minutes read as no break at all; 4 h would push nearly every afternoon or
 *  evening deferral past 22:00 to tomorrow. 2 h is a real break and usually still lands today. */
export const DEFER_GAP = 2 * HOUR_MS;
/** Books a put-off task in the first free slot from DEFER_GAP on, today, before its due. true when placed; else it gets the same
 *  floor as notBefore and the planner books it (another day). A split parent always goes to the planner (its sittings are what move). */
const deferIn = (w: Work, id: string, now: number): boolean => {
  const tk = w.tasks.get(id), from = now + DEFER_GAP;
  if (!tk) return false;
  const len = tk.start !== undefined && tk.end !== undefined ? tk.end - tk.start : tk.effort * 60_000;
  const split = [...w.tasks.values()].some((c) => c.parentId === id && !c.deletedAt);
  const s = split ? undefined : firstFree([...w.tasks.values()], id, from, len);
  const due = Math.min(tk.deadline ?? Infinity, tk.notAfter ?? Infinity);
  if (s === undefined || s + len > due) { w.tasks.set(id, { ...tk, notBefore: Math.max(tk.notBefore ?? 0, from) }); return false; }
  w.tasks.set(id, { ...tk, start: s, end: s + len });
  return true;
};

export const swipeLater = (id: string, now = Date.now()) => {
  let was: number | undefined;
  const plan: Opts = { later: id, only: [id] };
  // The first free slot 2 h on (deferIn), else the planner; it may still find nothing (a full run to the due): say so, not "moved".
  // A class or busy block never moves: nothing to learn, nothing said.
  return transact(now, (w) => {
    const tk = w.tasks.get(id); if (tk?.fixed) return;
    if (tk) { was = tk.start; w.log("later", tk); if (deferIn(w, id, now)) plan.only = []; } // placed by hand: the planner moves nothing
    w.toast = t("later");
  }, { cause: "user-task", plan, text: (_, w) => {
      if (was === undefined) return w.toast;
      // Where it went, named: its first new start (a long block may come back as sittings under it).
      const first = [...w.tasks.values()].filter((x) => (x.id === id || x.parentId === id) && !x.deletedAt && x.start !== undefined).map((x) => x.start!).sort((a, b) => a - b)[0];
      const title = w.tasks.get(id)?.title ?? "";
      return first === undefined || first === was ? t("laterStay", { title }) : t("laterTo", { title, when: at12(first, now) });
    } });
};

/** "Dừng" on a block under way: the minutes worked so far are kept (workedMin), the block shrinks to what is left (15 at least)
 *  and is booked as "later" is: the first free slot 2 h on (it once came back 15 min later), else the planner. One transaction, so Hoàn tác takes all of it back. */
export const stopLater = (id: string, now = Date.now()) => {
  let rest = 0;
  const plan: Opts = { later: id, only: [id] };
  return transact(now, (w) => {
    const tk = w.tasks.get(id);
    if (!tk || tk.fixed || tk.start === undefined || now <= tk.start) return;
    const worked = Math.round((now - tk.start) / 60000);
    rest = Math.max(15, Math.ceil((tk.effort - worked) / 5) * 5);
    w.tasks.set(id, { ...tk, workedMin: (tk.workedMin ?? 0) + worked, effort: rest, end: undefined });
    w.log("later", tk);
    if (deferIn(w, id, now)) plan.only = [];
  }, { cause: "user-task", plan, text: (_, w) => { const s = w.tasks.get(id)?.start; return rest && s !== undefined ? t("stopRest", { time: at12(s, now) }) : t("later"); } });
};

/** Starts the suggested gap task now. */
export const take = (id: string, start: number, end: number, now = Date.now()) =>
  transact(now, (w) => { const tk = w.tasks.get(id); if (tk) w.tasks.set(id, { ...tk, start, end, notBefore: start, notAfter: undefined, userDay: undefined, userEdited: [...(tk.userEdited ?? []), "start"] }); w.toast = t("moved", { title: tk?.title ?? "", time: at12(start, now) });
    // A scoped solve: only what the new slot displaces (and what waits for a time, for the old slot) is re-placed, not the whole calendar.
    w.only = [...w.tasks.values()].filter((x) => x.id !== id && !x.fixed && !x.doneAt && !x.deletedAt && x.start !== undefined && x.end !== undefined && x.start < end && start < x.end).map((x) => x.id).concat(waiting([...w.tasks.values()], now).map((x) => x.id));
  }, { cause: "user-task" });

/** Bắt đầu on a "Quá giờ" row: the whole block again in the first free gap today, after what runs now (never on top of it);
 *  no gap left today, the planner books it (as Để sau does) and the toast names where. Its time is never just dropped. */
export const resume = async (id: string, now = Date.now()) => {
  const all = await store.allTasks(), tk = all.find((x) => x.id === id);
  if (!tk || tk.start === undefined || tk.end === undefined) return swipeLater(id, now);
  const len = tk.end - tk.start, s = firstFree(all, id, now, len);
  return s === undefined ? swipeLater(id, now) : take(id, s, s + len, now);
};

/** "Lặp lại … hằng tuần" said yes: the repeat is created through the usual series path (Action.repeat). */
export const acceptSeries = (o: SeriesOffer, now = Date.now()) => apply([{ op: "create", title: o.title, kind: o.kind, effortMinutes: o.effort, repeat: o.rrule }], now);
/** The rolled-five-times question is asked once: true for the call that marks it (the one to ask), false once it is marked. */
export const markRolled = (id: string) => serial(async () => {
  const x = (await store.allTasks()).find((y) => y.id === id);
  if (!x || x.askedRolled) return false;
  await store.putTasks([{ ...x, askedRolled: true }]);
  return true;
});
/** Minutes worked on a task that stays open ("Nghỉ" after a 15-minute try): added to workedMin, nothing is planned or completed. */
export const addWorked = (id: string, minutes: number) => serial(async () => {
  const x = (await store.allTasks()).find((y) => y.id === id);
  if (x && minutes > 0) await store.putTasks([{ ...x, workedMin: (x.workedMin ?? 0) + minutes }]);
});
export const SERIES_NO = "series.no";
/** "Không": remembered, so the same title on the same weekday is not offered again. */
export async function declineSeries(key: string) {
  const no: string[] = JSON.parse((await store.kvGet(SERIES_NO)) ?? "[]");
  await store.kvSet(SERIES_NO, JSON.stringify([...no, key]));
}

/** Replan with no edits (morning, sync). */
export const putBack = async (id: string, start: number, now = Date.now()) => {
  const r = await transact(now, async (w) => { await act(w, { op: "edit", target: id, when: new Date(start).toISOString() }); w.toast = t("moved", { title: w.tasks.get(id)?.title ?? "", time: at12(start, now) }); }, { cause: "time-edit" });
  await seeMoves([id]);
  return r;
};

export const pin = (id: string, on = true, now = Date.now()) =>
  transact(now, (w) => {
    const tk = w.tasks.get(id);
    if (!tk) return;
    w.tasks.set(id, { ...tk, pinned: on, holdUntil: undefined, userEdited: on ? [...new Set([...(tk.userEdited ?? []), "start"])] : tk.userEdited });
    w.toast = t(on ? "pinned" : "unpinned", { title: tk.title });
  });

export const makeRoom = (fixId: string, deadline: number, now = Date.now()) =>
  transact(now, (w) => {
    const tk = w.tasks.get(fixId);
    if (!tk) return;
    for (const x of [tk, ...targets(w, fixId)]) w.tasks.set(x.id, { ...x, notBefore: deadline });
    w.toast = t("madeRoom", { title: tk.title });
  }, { cause: "conflict" });

/** One sentence can hold several rules ("tối T6 và sáng CN"), and past midnight is two: one transaction, one Undo. */
export const addRule = (r: Omit<Rule, "id" | "at"> | Omit<Rule, "id" | "at">[], now = Date.now()) =>
  transact(now, (w) => {
    const rs = [r].flat();
    for (const x of rs) pushRule(w, x);
    const texts = [...new Set(rs.map((x) => x.text))];
    if (texts.length > 1) w.toast = t("rulesKept", { n: texts.length });
  }, {
    text: (_, w) => { const m = w.moves[0]; if (m) w.sub = t("ruleSub", { title: m.title, when: at12(m.to, now) }); return w.toast; },
  });

export const removeRule = (id: string | string[], now = Date.now()) =>
  transact(now, (w) => {
    const ids = [id].flat(), gone = w.model.rules?.filter((x) => ids.includes(x.id)) ?? [];
    if (!gone.length) return;
    w.model = { ...w.model, rules: w.model.rules!.filter((x) => !ids.includes(x.id)) };
    w.toast = t("ruleGone", { text: [...new Set(gone.map((x) => x.text))].join(", ") });
  });

/** Forget what was learned from drags: an hour (its drags and cold weights) or a part of the day (its learned part weights and hypotheses). */
export const forgetWhen = (when: { hour: number } | { part: number }, now = Date.now()) =>
  transact(now, (w) => {
    const m = { ...w.model, arms: [...w.model.arms], parts: [...(w.model.parts ?? [])], hyps: (w.model.hyps ?? []).map((h) => ({ ...h })) };
    forgetLearned(m, when);
    w.model = m;
    w.toast = "hour" in when ? t("avoidGone", { a: when.hour }) : undefined;
  });

/** "Luôn vậy" (rule) or "Chỉ lần này" (off) on the hypothesis a drag gave (Model.hyps): the planner's arms are not touched. */
export const settleHyp = (kind: Kind, part: number, state: "rule" | "off", now = Date.now()) =>
  transact(now, (w) => {
    const m = { ...w.model, hyps: (w.model.hyps ?? []).map((h) => ({ ...h })) };
    settleLearned(m, kind, part, state);
    w.model = m;
  });

// Replans waiting for their turn are one: the tick, a foreground and a sync landing together plan once, not three times over the whole calendar.
let waitingReplan: Promise<Result> | undefined;
export function replan(now = Date.now(), toast?: (d: Diff) => string | undefined, cause: Cause = "timetable", only?: string[], veil = true, ripple?: { spans: Span[]; ids: string[] }) {
  const shared = !toast && !only && !ripple && veil; // only the plain whole-calendar replans are one: a narrowed one must not stand in for another, a silent one not for a shown one
  if (shared && waitingReplan) return waitingReplan;
  const r = transact(now, () => { if (waitingReplan === r) waitingReplan = undefined; }, { self: false, cause, veil, ripple, plan: only ? { only } : undefined, text: (d) => (d && toast ? toast(d) : undefined) }).then(quiet);
  if (shared) { waitingReplan = r; const clear = () => { if (waitingReplan === r) waitingReplan = undefined; }; r.then(clear, clear); }
  return r;
}

/** Applies upstream upserts and soft deletes, replans, and reports moved tasks. `plan` false stores only (a drain plans once at its end); upserts or deletes plan as the timetable's change. */
export function ingest(upserts: Task[], deletes: string[], now = Date.now(), notices: Notice[] = [], plan = true) {
  return transact(now, (w) => {
    // `upserts` were worked out from a snapshot taken before this write waited its turn: what the user did meanwhile wins.
    for (const u of upserts) {
      const x = w.tasks.get(u.id);
      if (!x) { w.tasks.set(u.id, u); continue; }
      const mine = x.userEdited?.includes("start") && x.start !== u.start;
      w.tasks.set(u.id, { ...u, doneAt: u.doneAt ?? x.doneAt, ...(x.userEdited?.includes("deleted") ? { deletedAt: u.deletedAt ?? x.deletedAt, userEdited: [...new Set([...(u.userEdited ?? []), "deleted"])] } : {}), ...(mine ? { start: x.start, end: x.end, userEdited: [...new Set([...(u.userEdited ?? []), "start"])] } : {}) });
    }
    for (const id of deletes) { const x = w.tasks.get(id); if (x && !x.doneAt) w.tasks.set(id, { ...x, deletedAt: now }); }
  }, {
    self: false,
    veil: false, // a sync plans silently: the veil is for the student's own reschedules
    cause: plan && (upserts.length || deletes.length) ? "timetable" : undefined,
    text: (d, w) => {
      if (notices.length === 1) w.sub = notices[0].sub;
      return notices.length ? notices.map((n) => n.title).join(". ") : d?.displaced.length ? t("synced", { n: d.displaced.length }) : t("syncedNew");
    },
  }).then(quiet);
}

const CLASS_KEY = "nlu.classMult";
/** Adds one ratio (actual or needed minutes over the guess) to a frame class's multiplier logs. */
async function learnClass(cls: string, ratio: number) {
  await store.kvSet(CLASS_KEY, JSON.stringify(addClassLog(classLogsOf(await store.kvGet(CLASS_KEY)), cls, ratio)));
}
/** The learned multiplier per frame class, for the reader's sizer. */
export const loadClassMult = async (): Promise<Record<string, number>> => classMults(classLogsOf(await store.kvGet(CLASS_KEY)));
/** The online NLU model learned from user corrections. */
export const loadNlu = async (now = Date.now()): Promise<NluLearned> => parseNluLearned(await store.kvGet(NLU_KEY), now);
/** "Cần thêm một buổi": a guessed length the user needed one more sitting of, a ratio above the guess. */
export async function needMore(x: Task, now = Date.now()) {
  if (x.cls && x.effortGuessed && x.guessMin) {
    await learnClass(x.cls, (x.guessMin + (x.maxSitting ?? 60)) / x.guessMin);
    const nlu = await loadNlu(now);
    learnDuration(nlu, x, x.guessMin + (x.maxSitting ?? 60), x.maxSitting, now);
    await store.kvSet(NLU_KEY, JSON.stringify(nlu));
  }
}

const sitIx = (c: Task) => Number(c.id.slice(c.id.lastIndexOf("#") + 1)) || 0;
const sitsOf = (w: Work, parentId: string) => [...w.tasks.values()].filter((c) => c.parentId === parentId && !c.deletedAt).sort((a, b) => sitIx(a) - sitIx(b));
const openSits = (w: Work, parentId: string) => sitsOf(w, parentId).filter((c) => !c.doneAt);
/** "Cần thêm một buổi" / "Còn nữa": one sitting more, the same length as the last open one (the last one, once all are done), after it; the planner places it. */
/** After a sitting is added or dropped, the open ones are placed again from scratch, so they spread evenly up to the due
 * (one a day, sized by free time). A running one, one pinned or set by hand, and a done one stay. Returns how many were freed. */
function respread(w: Work, parentId: string, now: number): number {
  let n = 0;
  for (const c of openSits(w, parentId)) {
    if (c.pinned || c.userEdited?.includes("start") || (c.start !== undefined && c.end !== undefined && c.start <= now && now < c.end)) continue;
    w.tasks.set(c.id, { ...c, start: undefined, end: undefined }); n++;
  }
  return n;
}

/** One sitting more, a copy of the last one (no time yet); an unsplit task first becomes its own first sitting. Returns its id, or undefined when there is none to copy. */
function addOne(w: Work, parentId: string): string | undefined {
  const parent = w.tasks.get(parentId);
  // An unsplit task becomes a split one: it is its own first sitting (time and done state kept), and the parent is the container.
  if (parent && !parent.deletedAt && !sitsOf(w, parentId).length) {
    w.tasks.set(`${parentId}#1`, { ...parent, id: `${parentId}#1`, parentId });
    w.tasks.set(parentId, { ...parent, start: undefined, end: undefined, doneAt: undefined, pinned: false });
  }
  const last = openSits(w, parentId).pop() ?? sitsOf(w, parentId).pop();
  if (!last) return undefined;
  const kids = [...w.tasks.values()].filter((c) => c.parentId === parentId);
  const added = `${parentId}#${Math.max(...kids.map(sitIx)) + 1}`; // past every id made, deleted ones too
  w.tasks.set(added, { ...last, id: added, start: undefined, end: undefined, pinned: false, fixed: undefined, notBefore: undefined, userEdited: undefined, doneAt: undefined, deletedAt: undefined });
  return added;
}

export function addSitting(parentId: string, now = Date.now()): Promise<Result> {
  let added: string | undefined;
  return transact(now, (w) => {
    added = addOne(w, parentId);
    if (!added) return;
    w.toast = t("sittingAdded", { title: w.tasks.get(added)!.title });
    const n = respread(w, parentId, now);
    if (n > 1) w.sub = t("respread", { n });
  }, {
    cause: "create",
    text: (d, w) => { const p = d?.placed.find((x) => x.id === added); if (p && !w.sub) w.sub = at12(p.start, now); return w.toast; },
  });
}
/** "Còn nữa" shows on a guessed task's last sitting (by time; the task itself when it is unsplit) once it is done or running now; never for a said length. */
export function lastMore(sits: Task[], now: number): Task | undefined {
  const last = sits.filter((c) => !c.deletedAt).sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity)).pop();
  if (!last || !last.cls || !last.effortGuessed || !last.guessMin) return undefined;
  const running = last.start !== undefined && last.end !== undefined && last.start <= now && now < last.end;
  return last.doneAt || running ? last : undefined;
}
/** "Còn nữa": one sitting more, and the class learns the guess needed one (as "Cần thêm một buổi" does). */
export async function stillMore(last: Task, now = Date.now()): Promise<Result> {
  const r = await addSitting(last.parentId ?? last.id, now);
  await needMore(last);
  return r;
}
/** "Bớt một buổi": the last open sitting goes; only with two or more open, so the split keeps one. */
/** Drops one open sitting (`id`, else the last) and spreads the rest again; never the last open one, which would leave none. */
export function dropSitting(parentId: string, now = Date.now(), id?: string): Promise<Result> {
  return transact(now, async (w) => {
    w.only = [parentId]; // the respread is the task's own sittings; nothing else moves
    const open = openSits(w, parentId);
    if (open.length < 2) return;
    await act(w, { op: "delete", target: (open.find((c) => c.id === id) ?? open[open.length - 1]).id });
    w.toast = t("sittingDropped", { title: open[0].title });
    const n = respread(w, parentId, now);
    if (n > 1) w.sub = t("respread", { n });
  }, { cause: "user-task", text: (_, w) => w.toast });
}

/** The due moved: the open sittings are made again for the days now left (more or fewer, longer or shorter, with a buffer) and spread.
 *  Done, pinned, hand-set and running sittings stay. Call it after a deadline edit on a split task. */
export function refit(parentId: string, now = Date.now()): Promise<Result> {
  return transact(now, async (w) => {
    const p = w.tasks.get(parentId);
    if (!p || p.deletedAt || p.doneAt || p.deadline === undefined || p.deadline <= now) return;
    const all = sitsOf(w, parentId), open = openSits(w, parentId);
    const keep = (c: Task) => c.pinned || c.userEdited?.includes("start") || (c.start !== undefined && c.end !== undefined && c.start <= now && now < c.end);
    const fixed = open.filter(keep), free: number[] = [], rest = [...w.tasks.values()].filter((x) => x.parentId !== parentId);
    // shortcut: a day's free time is its cap minus the timed work already on it; the planner's finer view (rest of today, class days) is not repeated
    for (let d = dayStart(now); d < p.deadline; d = addDays(d, 1)) {
      const e = addDays(d, 1), load = rest.reduce((s, x) => (!x.doneAt && !x.deletedAt && x.start !== undefined && x.end !== undefined && x.start < e && x.end > d ? s + Math.min(x.end, e) - Math.max(x.start, d) : s), 0);
      free.push(Math.max(0, capOf(rest, d, now).ms - load) / 3600_000);
    }
    const left = p.effort - all.filter((c) => c.doneAt).reduce((a, c) => a + c.effort, 0) - fixed.reduce((a, c) => a + c.effort, 0);
    if (left <= 0 || !open.length) return;
    const { sizes, short } = resize({ left, cap: p.maxSitting, floor: minSitting(p), free, slip: slipOf(w.model, p.kind), misses: p.misses });
    const free_ = open.filter((c) => !keep(c));
    while (free_.length < sizes.length) { const id = addOne(w, parentId); if (!id) break; free_.push(w.tasks.get(id)!); }
    while (free_.length > sizes.length) await act(w, { op: "delete", target: free_.pop()!.id });
    free_.forEach((c, i) => w.tasks.set(c.id, { ...w.tasks.get(c.id)!, effort: sizes[i], start: undefined, end: undefined }));
    w.toast = t(short ? "refitShort" : "refit", { title: p.title, k: sizes.length + fixed.length });
  }, { cause: "deadline", text: (_, w) => w.toast });
}

/** "chia n buổi": the task ends with n open sittings in one change: split or re-split, copies added or the last open ones dropped, then spread. */
export function splitInto(id: string, n: number, now = Date.now()): Promise<Result> {
  return transact(now, async (w) => {
    const task = w.tasks.get(id);
    if (!task || task.deletedAt || task.doneAt || task.fixed || task.rrule) return; // the same tasks the sittings button offers
    while (openSits(w, id).length < n && addOne(w, id)) continue;
    while (openSits(w, id).length > n) await act(w, { op: "delete", target: openSits(w, id).pop()!.id });
    respread(w, id, now);
    w.toast = t("plannedSplit", { title: task.title, k: openSits(w, id).length });
  }, { cause: "create", text: (_, w) => w.toast });
}

/** "bỏ lặp": the series rule goes from every occurrence of it. The open ones from this one on are deleted; this one and the past stay. */
export function clearRepeat(id: string, now = Date.now()): Promise<Result> {
  return transact(now, async (w) => {
    const me = w.tasks.get(id);
    if (!me?.rrule || me.section) return;
    const key = seriesKey(me);
    for (const x of [...w.tasks.values()].filter((y) => y.rrule && seriesKey(y) === key)) {
      if (x.id !== me.id && !x.deletedAt && !x.doneAt && at(x) >= at(me)) await act(w, { op: "delete", target: x.id });
      w.tasks.set(x.id, { ...w.tasks.get(x.id)!, rrule: undefined }); // done ones too: a repeat left on any of them would be made again
    }
    w.toast = t("repeatCleared", { title: me.title });
  }, { cause: "delete", text: (_, w) => w.toast });
}

/** "Không cần ôn": the prep is marked dropped (skipPrep: no replan makes it again) and its open sittings are deleted. One undo. */
export function dropPrep(id: string, now = Date.now()): Promise<Result> {
  return transact(now, async (w) => {
    const tk = w.tasks.get(id);
    if (!tk || tk.deletedAt) return;
    const sits = [...w.tasks.values()].filter((c) => c.parentId === id && !c.doneAt && !c.deletedAt);
    w.tasks.set(id, skipPrep(tk, now));
    w.log("delete", tk);
    for (const c of sits) await act(w, { op: "delete", target: c.id });
    w.toast = t("deleted", { title: tk.title });
  }, { cause: "delete", text: (_, w) => w.toast });
}

/** Marks tasks placed over a day ago and still in place as kept. */
export const keepSweep = (now = Date.now()) => serial(() => keepSweepNow(now));
async function keepSweepNow(now: number) {
  const [tasks, { kept, placed }] = [await store.allTasks(), await store.keptPlaced()];
  // kept only when the slot has passed and the task was finished within an hour of it; never for a future or unfinished block
  const finished = tasks.filter((x) => !x.deletedAt && x.start !== undefined && x.end !== undefined && x.end <= now && x.doneAt !== undefined && Math.abs(x.doneAt - x.start) <= HOUR_MS && !kept.has(x.id) && (placed.get(x.id) ?? now) <= now - DAY);
  if (!finished.length) return;
  const moved = new Set((await store.allEvents()).filter((e) => (e.type === "drag" || e.type === "later") && e.at > (placed.get(e.taskId) ?? 0)).map((e) => e.taskId)); // moved since placed: not the slot that was kept
  const due = finished.filter((x) => !moved.has(x.id));
  if (!due.length) return;
  let m = await store.loadModel(now), own = false;
  for (const x of due) {
    const ev: TaskEvent = { id: uid(), taskId: x.id, type: "kept", at: now };
    stat(m, ev, x);
    m = learn(m, ev, x, own); // one copy of the ~500 KB model for the whole sweep, not one per task
    own = true;
    await store.putEvent(ev);
  }
  await store.saveModel(m);
}

export { pickNow } from "./now";

/** Unpins a task the user fixed in place and lets the planner choose again (the "move mine" answer to an overlap). */
export const moveMine = (id: string, now = Date.now()) =>
  transact(now, (w) => {
    const tk = w.tasks.get(id);
    if (tk) w.tasks.set(id, { ...tk, fixed: tk.source === "user" ? undefined : tk.fixed, start: undefined, end: undefined, pinned: false, notBefore: tk.notBefore === tk.start ? undefined : tk.notBefore, userEdited: tk.userEdited?.filter((f) => f !== "start") });
  }, { cause: "conflict" });

/** Moves a flexible task (or its open sittings) to another day, keeping its part of the day (tods): no clock, the planner picks the slot that day.
 *  `part` (minutes after midnight) sets the part instead ("Dời: chiều nay"). A fixed task (a class, an exam, a busy block) is not moved; nothing is written then. */
export const moveToDay = async (id: string, dayMs: number, now = Date.now(), part?: [number, number]): Promise<Result> => {
  const all = await store.allTasks();
  const twin = mergeTwin(all, id, dayMs);
  if (twin && !part) return mergeInto(id, twin.id, now);
  const ids = new Set<string>();
  const was = all.filter((x) => x.id === id || x.parentId === id);
  const r = await moveToDayRun(id, dayMs, now, part, ids);
  // The day had no room: the task would be left with no time and a one-day window. Put it back where it was instead.
  const after = new Set((await store.allTasks()).filter((x) => ids.has(x.id) && x.start === undefined).map((x) => x.id));
  if (r.changed && was.some((x) => after.has(x.id) && x.start !== undefined)) { await r.undo(); return { ...r, changed: false, toast: t("noRoom"), undoable: false }; }
  return r;
};
/** A repeat's occurrence dropped on a day that already has one of the same series, starting within 2 h of it or in the same part
 *  of the day: that occurrence, which the drop then merges into. Not for a done, fixed or untimed one. */
export const mergeTwin = (all: Task[], id: string, dayMs: number): Task | undefined => {
  const me = all.find((x) => x.id === id);
  if (!me?.rrule || me.fixed || me.start === undefined) return undefined;
  const d = dayStart(dayMs), key = seriesKey(me), tod = (v: number) => v - dayStart(v);
  if (d === dayStart(me.start)) return undefined; // dropped on its own day: nothing to merge
  return all.find((x) => x.id !== id && x.rrule && seriesKey(x) === key && !x.doneAt && !x.deletedAt && !x.fixed && x.start !== undefined && x.end !== undefined
    && dayStart(x.start) === d && (Math.abs(tod(x.start) - tod(me.start!)) < 2 * HOUR_MS || partAt(new Date(x.start).getHours()) === partAt(new Date(me.start!).getHours())));
};

/** Merges a repeat's occurrence into its twin on another day: the dragged one goes (this one only; the series stays), the twin keeps
 *  its time and grows by the sitting buffer (padded, as resize pads a sitting: at most 30 min), never by the dragged one's whole length.
 *  One transaction: Hoàn tác brings both back. */
export const mergeInto = (id: string, into: string, now = Date.now()) =>
  transact(now, (w) => {
    const me = w.tasks.get(id), tw = w.tasks.get(into);
    if (!me || !tw || tw.start === undefined) return;
    const len = padded(tw.effort, slipOf(w.model, tw.kind), tw.misses), end = tw.start + len * 60_000;
    // marked gone as a delete is (the series keeps the record, so it is not made again), but not logged: a merge is no "not this slot"
    w.tasks.set(id, { ...me, deletedAt: now, userEdited: [...new Set([...(me.userEdited ?? []), "deleted"])] });
    w.tasks.set(into, { ...tw, effort: len, end });
    // what the longer block now covers is planned again; nothing else moves
    w.only = [...w.tasks.values()].filter((x) => x.id !== into && !x.fixed && !x.doneAt && !x.deletedAt && x.start !== undefined && x.end !== undefined && x.start < end && tw.start! < x.end).map((x) => x.id);
    w.toast = t("merged", { title: tw.title, when: at12(tw.start, now), n: len - tw.effort });
  }, { cause: "user-task", text: (_, w) => w.toast });

const moveToDayRun = (id: string, dayMs: number, now: number, part: [number, number] | undefined, ids: Set<string>) => {
  let title = "";
  return transact(now, (w) => {
    w.only = [];
    const tk = w.tasks.get(id);
    const d = dayStart(dayMs);
    if (!tk || tk.fixed || tk.doneAt || tk.deletedAt || d < dayStart(now) || d > dayStart(now) + 29 * DAY) return; // past or beyond the planning horizon: no cells, the task would vanish
    const nextDay = new Date(d); nextDay.setDate(nextDay.getDate() + 1); // not d + DAY: a 23 or 25 hour day
    for (const x of targets(w, id)) { // a split parent moves its open sittings, which are what is planned
      ids.add(x.id);
      w.tasks.set(x.id, { ...x, start: undefined, end: undefined, pinned: false, notBefore: d, notAfter: nextDay.getTime(), userDay: true, ...(part ? { tods: [part] } : {}), userEdited: x.userEdited?.filter((f) => f !== "start") });
    }
    title = tk.title;
    w.only = [...ids];
    w.toast = t("moved", { title: tk.title, time: day(d, now) });
  }, { cause: "user-task", text: (df, w) => { // say where it really landed, not where it was dropped
    const p = df?.placed.find((x) => ids.has(x.id));
    return p && title ? t("moved", { title, time: day(dayStart(p.start), now) }) : w.toast;
  } });
};

/** A change the clock or a sync made, not the user: its result shows no Undo. */
const quiet = (r: Result): Result => ({ ...r, undoable: false });

/** Future upstream tasks (lectures, exams, assignments, preps) to drop when the campus is disconnected; past ones stay. */
export const futureDlu = (tasks: Task[], now: number) =>
  tasks.filter((x) => (x.source === "dlu" || x.forId) && !x.deletedAt && (x.start ?? x.deadline ?? 0) > now);

/** Soft-deletes them through the usual path so the calendar mirror follows. */
export const removeImported = (now = Date.now()) =>
  transact(now, async (w) => {
    for (const x of futureDlu([...w.tasks.values()], now)) w.tasks.set(x.id, { ...x, deletedAt: now, userEdited: [...new Set([...(x.userEdited ?? []), "deleted"])] });
  });

// Rebalance: a dry plan that only proposes. Nothing moves until applyProposal; a proposal is dropped once the task set changes.
const REB = { prop: "rebalance.proposal", off: "rebalance.dismissed", day: "rebalance.day" };
const atRisk = (ws: Warn[], now: number) => ws.filter((w) => w.deadline <= now || w.free < w.need);
/** Days (next 7, from today) whose booked time is over the day's cap. shortcut: the cap is capOf without what was learned, as policy.ts uses. */
const overDays = (tasks: Task[], now: number) => {
  const out = new Set<number>(), d0 = dayStart(now);
  for (let i = 0; i < 7; i++) {
    const d = addDays(d0, i), e = addDays(d, 1);
    const load = tasks.reduce((s, x) => (!x.doneAt && !x.deletedAt && x.start !== undefined && x.end !== undefined && x.start < e && x.end > d ? s + Math.min(x.end, e) - Math.max(x.start, d) : s), 0);
    if (load > capOf(tasks, d, now, 0, false).ms) out.add(d);
  }
  return out;
};
/** The task set as ids, starts and ends: a proposal is only for the calendar it was made from. */
const taskSig = (tasks: Task[]) => {
  const s = tasks.map((x) => `${x.id}:${x.start ?? ""}:${x.end ?? ""}`).sort().join("|");
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return `${h >>> 0}:${s.length}`;
};
const rawProposal = async () => {
  try { return JSON.parse((await store.kvGet(REB.prop)) ?? "null") as { sig: string; moves: Move[] } | null; } catch { return null; }
};

/** The fresh proposal's moves for this task set, or undefined when none is stored or the tasks changed since. */
export async function proposalFor(tasks: Task[]): Promise<Move[] | undefined> {
  const p = await rawProposal();
  return p && p.sig === taskSig(tasks) ? p.moves : undefined;
}

/** A dry plan with the solver free to move placed tasks. Kept only when it moves something and helps: an overloaded day drops under its cap, or an at-risk deadline is saved. `force`: ignore a dismissal (the user asked). */
export async function proposeRebalance(now = Date.now(), force = false): Promise<Move[] | undefined> {
  const tasks = await store.allTasks(), sig = taskSig(tasks);
  if (!force && (await store.kvGet(REB.off)) === sig) return undefined;
  const moves = await planRebalance(now, tasks);
  if (!moves) { await store.kvSet(REB.prop, ""); return undefined; }
  await store.kvSet(REB.prop, JSON.stringify({ sig, moves }));
  return moves;
}

/** The dry plan's moves when they help, else undefined. Writes nothing: the week's link asks this to show only when there is something to move. */
export async function canRebalance(now = Date.now()): Promise<boolean> {
  return !!(await planRebalance(now, await store.allTasks()));
}

// The last dry plan, per calendar and quarter hour: the week's link and its tap (and the once-a-day offer) share one solve.
let rebCache: { key: string; moves: Move[] | undefined } | undefined;
async function planRebalance(now: number, tasks: Task[]): Promise<Move[] | undefined> {
  const key = `${taskSig(tasks)}@${Math.floor(now / (15 * 60_000))}`;
  if (rebCache?.key === key) return rebCache.moves;
  // A proposal only counts when it drops an overloaded day or saves an at-risk deadline: with neither, the solve (seconds on a dense calendar, on the JS thread) cannot help.
  const open = (w: Warn) => tasks.some((x) => x.id === w.id && !x.doneAt && !x.deletedAt);
  const risky = atRisk((await loadWarn()).filter(open), now);
  const moves = !risky.length && !overDays(tasks, now).size ? undefined : await solveRebalance(now, tasks, risky);
  rebCache = { key, moves };
  return moves;
}
async function solveRebalance(now: number, tasks: Task[], risky: Warn[]): Promise<Move[] | undefined> {
  const box: { w?: Work } = {};
  const r = await transact(now, (w) => { box.w = w; }, { dry: true, cause: "deadline", fill: false });
  const moves = r.moves ?? [];
  const after = new Set(atRisk(r.warn ?? [], now).map((w) => w.id));
  const saved = risky.some((w) => !after.has(w.id));
  const helps = overDays(tasks, now).size > overDays([...box.w!.tasks.values()], now).size || saved;
  return moves.length && helps ? moves : undefined;
}

/** Applies the proposal exactly: each move's task starts at its proposed time, its length kept, nothing replanned. One undo. */
export async function applyProposal(now = Date.now()): Promise<Result | undefined> {
  const p = await rawProposal();
  if (!p?.moves.length) return undefined;
  await store.kvSet(REB.prop, "");
  const r = await transact(now, (w) => {
    if (taskSig([...w.tasks.values()]) !== p.sig) return; // the tasks changed since: stale, nothing moves
    for (const m of p.moves) {
      const x = w.tasks.get(m.id);
      if (x?.start !== undefined && x.end !== undefined) w.tasks.set(m.id, { ...x, start: m.to, end: m.to + (x.end - x.start) });
    }
  });
  if (!r.changed) return undefined;
  const moves = p.moves.map((m) => ({ ...m, at: now, self: true }));
  await recordMoves(moves); // the trail only: the user chose these, so no brief
  return { ...r, toast: t("rebalApplied", { n: moves.length }), moves };
}

/** "Để nguyên": the proposal goes and is not offered again until the tasks change. */
export async function dismissProposal(): Promise<void> {
  await store.kvSet(REB.off, taskSig(await store.allTasks()));
  await store.kvSet(REB.prop, "");
}

/** The open app after a replan: a day overloaded or a deadline at risk proposes, at most once a day. */
export async function maybeRebalance(now = Date.now()): Promise<Move[] | undefined> {
  const day = String(dayStart(now));
  if ((await store.kvGet(REB.day)) === day) return undefined;
  const tasks = await store.allTasks();
  if (!atRisk(await loadWarn(), now).length && !overDays(tasks, now).size) return undefined;
  await store.kvSet(REB.day, day);
  return proposeRebalance(now);
}
