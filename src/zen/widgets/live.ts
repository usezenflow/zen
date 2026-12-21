// Relative imports: vitest has no "@/" alias.
import { hhmm, live } from "../components/cal";
import { typeOf } from "../lib/kinds";
import type { Task } from "../lib/types";

/** What the Live Activity draws (ZenLive.ios.tsx). Times are epoch ms: the layout turns them into Dates for its timers. */
export interface LiveProps {
  title: string;
  /** The app's kind tint: a task, a study or exam prep sitting, an assignment's work. */
  kind: "task" | "study" | "asg";
  times: string; // "14:00 – 15:30"
  start: number;
  end: number;
  url: string;
}

/** The planned block running at `now`, as zenflow's notice picks it: a task or a prep sitting, not a class, exam or bare due date. */
export function liveOf(tasks: Task[], now: number): LiveProps | null {
  const x = tasks
    .filter((t) => live(t) && t.start !== undefined && t.end !== undefined && t.start <= now && now < t.end)
    .filter((t) => ["plan", "exam_prep", "assignment_prep"].includes(typeOf(t)))
    .sort((a, b) => a.start! - b.start!)[0];
  if (!x) return null;
  const ty = typeOf(x);
  return {
    title: x.title,
    kind: ty === "assignment_prep" ? "asg" : ty === "exam_prep" || x.kind === "study" ? "study" : "task",
    times: `${hhmm(x.start!)} – ${hhmm(x.end!)}`,
    start: x.start!,
    end: x.end!,
    url: `zen:///?open=${encodeURIComponent(x.id)}`,
  };
}

type Factory = typeof import("./ZenLive.ios").default;
// The activity this run started and what it shows: an unchanged block keeps it instead of flashing a new one.
let shown: { id: string; sig: string } | undefined;

/** Keeps one Live Activity on the running block, and none when nothing runs. Never throws: a widget push must not fail on it. */
export async function syncLive(factory: Factory | undefined, tasks: Task[], now: number): Promise<void> {
  if (!factory) return;
  try {
    const want = liveOf(tasks, now);
    const sig = want ? JSON.stringify(want) : "";
    const open = factory.getInstances();
    const kept = want && shown?.sig === sig ? open.find((a) => a.getId() === shown?.id) : undefined;
    await Promise.all(open.filter((a) => a !== kept).map((a) => a.end("immediate").catch(() => {})));
    if (kept || !want) {
      if (!want) shown = undefined;
      return;
    }
    // Stale at its end: the system dims it if the app never gets to end it.
    shown = { id: factory.start(want, want.url, new Date(want.end)).getId(), sig };
  } catch {
    shown = undefined; // Live Activities off for zen, or iOS before 16.2
  }
}
