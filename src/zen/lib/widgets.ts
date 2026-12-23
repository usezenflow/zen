import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import { DONE, type WidgetData, type WidgetName } from "@/zen/widgets/data";
import { USES, instants, slim, widgetData } from "@/zen/widgets/build";
import { syncLive } from "@/zen/widgets/live";
import { taskKindOf, type TaskKind } from "@/shared";
import { localServer } from "@/lib/local-api";
import type { Session } from "@/server/generated/prisma";
import type { Kind, Task } from "./types";

// A binary built before expo-widgets was added has no native module; importing it would crash the app, so load lazily.
const has = Platform.OS !== "web" && !!requireOptionalNativeModule("ExpoWidgets");
const W: typeof import("expo-widgets") | undefined = has ? require("expo-widgets") : undefined; // eslint-disable-line @typescript-eslint/no-require-imports
const widgets: typeof import("@/zen/widgets").widgets = has ? require("@/zen/widgets").widgets : {}; // eslint-disable-line @typescript-eslint/no-require-imports
const liveActivity: typeof import("@/zen/widgets").live = has ? require("@/zen/widgets").live : undefined; // eslint-disable-line @typescript-eslint/no-require-imports

const KIND: Record<TaskKind, Kind> = { STUDY: "study", EXAM_PREP: "study", WORK: "work", SOCIAL: "social", PERSONAL: "self" };
const FIXED = { LECTURE: "lecture", EXAM: "exam", DND: "busy", HOLIDAY: "busy" } as const;

/** A session in the shape the widget builder reads. Pure, so it is tested. */
export function taskOf(r: Session, types: Map<string, Session["type"]>): Task {
  const parent = r.prepForSessionId ? types.get(r.prepForSessionId) : undefined;
  const synced = r.source === "PORTAL" || r.source === "LMS";
  const start = r.scheduledStartTime?.getTime();
  return {
    id: r.id, title: r.title, kind: KIND[taskKindOf(r.title, r.type, parent)], source: synced ? "dlu" : "user", effort: r.durationMinutes,
    fixed: r.type in FIXED ? FIXED[r.type as keyof typeof FIXED] : undefined,
    forId: r.prepForSessionId ? `${parent === "ASSIGNMENT" ? "dlu:lms:" : "dlu:"}${r.prepForSessionId}` : undefined,
    parentId: r.type === "ASSIGNMENT" && r.planGroupId && start !== undefined ? r.planGroupId : undefined,
    location: r.location ?? undefined, start, end: start === undefined ? undefined : start + r.durationMinutes * 60_000,
    deadline: r.deadline?.getTime(), doneAt: r.completedAt?.getTime(), createdAt: r.createdAt.getTime(),
  };
}

/** The sessions of the coming week, as tasks. */
async function allTasks(): Promise<Task[]> {
  const s = await localServer(), now = Date.now();
  const rows = await s.prisma.session.findMany({ where: { userId: "local", deleted: false, scheduledStartTime: { gte: new Date(now - 86400_000), lte: new Date(now + 8 * 86400_000) } } });
  const types = new Map(rows.map((r) => [r.id, r.type]));
  return rows.map((r) => taskOf(r, types));
}

const swipeDone = async (id: string) => {
  const s = await localServer();
  await s.handle({ method: "POST", path: `/sessions/${encodeURIComponent(id)}/complete` });
  pushWidgets(); // past the adapter, which pushes for every other write
};

let timer: ReturnType<typeof setTimeout> | undefined, onTicked: (() => void) | undefined;
// Pushes and tick reads run one at a time: two at once would both apply the same tick, or one push would wipe what the other read.
let chain: Promise<unknown> = Promise.resolve();
const serial = (fn: () => Promise<unknown>) => (chain = chain.then(fn).catch(() => {}));
// Skip redundant reloadTimelines/updateSnapshot calls: each iOS reload invalidates the widget and burns extension budget.
const sent = new Map<string, string>();

/** Rebuilds every widget now (the background task, which can't wait on a debounce). */
export const pushWidgetsNow = () => (W ? serial(push) : Promise.resolve());

/** Rebuilds every widget from the store; debounced so a burst of writes pushes once. */
export function pushWidgets() {
  if (!W) return;
  clearTimeout(timer);
  timer = setTimeout(() => void serial(push), 1500);
}

/** Applies ticks made on the widget that the app has not seen; true when any was new. A push writes `ticked: []`, so it reads these first.
 *  shortcut: iOS only. Android keeps them in native prefs with no JS getter (live taps still arrive as events); a native getter in the expo-widgets patch would close it. */
async function drain(): Promise<boolean> {
  if (Platform.OS !== "ios") return false;
  let tl: Awaited<ReturnType<NonNullable<typeof widgets.ZenToday>["getTimeline"]>> | undefined;
  try { tl = await widgets.ZenToday?.getTimeline(); } catch { return false; }
  const ids = new Set(tl?.flatMap((x) => x.props?.ticked ?? []) ?? []);
  if (!ids.size) return false;
  const live = new Set((await allTasks()).filter((x) => !x.doneAt && !x.deletedAt).map((x) => x.id));
  let any = false;
  for (const id of ids) if (live.has(id)) { await swipeDone(id); any = true; }
  return any;
}

// The task set the last full push was built from: an unchanged one (and no tick) repeats the timeline already sent.
let lastTasks = "";
async function push() {
  let any = false;
  try { any = await drain(); } catch { return; } // swipeDone failed: keep unapplied ticks in the timeline for the next try
  if (any) { sent.delete("ZenToday"); onTicked?.(); }
  const tasks = await allTasks();
  const now = Date.now();
  // Before the unchanged-tasks return: a block starts or ends with the same task list.
  if (Platform.OS === "ios") await syncLive(liveActivity, tasks, now);
  const tasksSig = JSON.stringify([new Date(now).toDateString(), tasks.map(({ vec: _v, ...x }) => x)]);
  if (!any && tasksSig === lastTasks) return;
  const at = instants(tasks, now);
  const full = at.map((t) => ({ date: new Date(t), props: widgetData(tasks, t, "") })); // built once
  if (Platform.OS === "ios") { // iOS redraws on its own clock from a timeline
    for (const [name, w] of Object.entries(widgets) as [WidgetName, NonNullable<(typeof widgets)[WidgetName]>][]) {
      const sub = slim(full, USES[name]);
      // Ignore sub-minute jitter on entry 0's date when entry 0's props and all future entries are unchanged.
      const sig = JSON.stringify(sub.map((e, i) => (i ? [e.date.getTime(), e.props] : e.props)));
      if (sent.get(name) === sig) continue;
      w.updateTimeline(sub);
      sent.set(name, sig);
    }
    lastTasks = tasksSig;
    return;
  }
  // Android shows one snapshot: slimmed per widget so static/simple widgets never store or bridge a 75-entry timeline.
  for (const [name, w] of Object.entries(widgets) as [WidgetName, NonNullable<(typeof widgets)[WidgetName]>][]) {
    const sub = slim(full, USES[name]);
    const tl = sub.length > 1 ? sub.map(({ date, props }) => { const { ticked: _t, ...p } = props; return { at: date.getTime(), p }; }) : undefined;
    const snap = { ...(sub[0]?.props ?? ({} as WidgetData)), ticked: [], ...(tl ? { tl } : {}) } as WidgetData;
    const sig = JSON.stringify(sub.map((e, i) => (i ? [e.date.getTime(), e.props] : e.props)));
    if (sent.get(name) === sig) continue;
    w.updateSnapshot(snap);
    sent.set(name, sig);
  }
  lastTasks = tasksSig;
}

/** Applies ticks made on the widget: live taps now, and on iOS the ones made while the app was closed. */
export function listenWidgets(onTick: () => void) {
  if (!W) return () => {};
  onTicked = onTick;
  const sub = W.addUserInteractionListener((e) => {
    if (e.target.startsWith(DONE)) void swipeDone(e.target.slice(DONE.length)).then(onTick).catch(() => {});
  });
  void serial(async () => { if (await drain()) onTick(); });
  return () => { sub.remove(); if (onTicked === onTick) onTicked = undefined; };
}
