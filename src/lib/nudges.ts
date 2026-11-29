// Start and overrun nudges (magic.html 7p, 7q): one calm notification when a block begins, and "Xong chưa?" when it runs past its end
// with nothing ticked. Silence is never read as a miss. Scheduling is kept apart from reminders.ts (its own prefix and categories).
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { plain, t } from "./i18n";
import { GRACE, MICRO_MIN } from "../planner/policy";
import { dueOf } from "../planner/features";
import { soundOf, upcoming } from "./reminders";
import { allTasks } from "./store";
import { apply, swipeLater } from "./apply";
import type { Task } from "./types";

const PREFIX = "nudge:";
const MAX = 20; // iOS keeps 64 pending notifications in all; reminders have most of the rest
const START_CAT = "zen-start";
export type NudgeAction = "start" | "later" | "done";

export interface Nudge { id: string; at: number; kind: "start" | "over"; title: string; n?: number }
const WRAP_HOUR = 21; // the one "did you finish?" of the day, at once, not after every block

/** Start nudges for open, timed, flexible tasks the user placed (pinned, or their own start), plus one end-of-day "did you finish?" naming how many of
 *  today's blocks are still unticked. A block Zen placed is passive. Soonest first. */
export function nudgesOf(tasks: Task[], now: number): Nudge[] {
  // a said block with a reminder still to ring gets no start nudge: the reminder is its one ping before the start
  const reminded = new Set(upcoming(tasks, now).map((r) => r.id));
  const wrapAt = new Date(now).setHours(WRAP_HOUR, 0, 0, 0), left = wrapAt > now ? overdue(tasks, wrapAt) : [];
  const day: Nudge[] = left.length ? [{ id: "day", at: wrapAt, kind: "over", title: left[0].title, n: left.length }] : [];
  return [...tasks
    .filter((x) => !x.doneAt && !x.deletedAt && !x.fixed && x.start !== undefined && x.end !== undefined)
    .flatMap((x): Nudge[] => {
      const said = !!x.pinned || !!x.userEdited?.includes("start");
      return said && x.start! > now && !reminded.has(x.id) ? [{ id: x.id, at: x.start!, kind: "start" as const, title: x.title }] : [];
    }), ...day]
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX);
}

/** The start nudge offers Bắt đầu (opens the app) or Xong (done early, in the background). The end-of-day question has no buttons: it opens the app, where each block is ticked. */
export async function registerNudgeCategories() {
  if (Platform.OS === "web") return;
  await Notifications.setNotificationCategoryAsync(START_CAT, [
    { identifier: "start", buttonTitle: t("startLab"), options: { opensAppToForeground: true } },
    { identifier: "done", buttonTitle: t("markDone"), options: { opensAppToForeground: false } },
  ]);
}

/** Replaces the nudges from the store (like pushReminders, which is separate): the caller runs it where reminders are pushed. */
export async function pushNudges(now = Date.now()) {
  if (Platform.OS === "web") return;
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  await registerNudgeCategories();
  const want = nudgesOf(await allTasks(), now), ids = new Set(want.map((n) => `${PREFIX}${n.kind}:${n.id}`));
  // Only what is no longer wanted is cancelled: a same-id schedule replaces in place, so a killed app never sits with none.
  for (const n of await Notifications.getAllScheduledNotificationsAsync())
    if (n.identifier.startsWith(PREFIX) && !ids.has(n.identifier)) await Notifications.cancelScheduledNotificationAsync(n.identifier);
  for (const n of want) {
    const over = n.kind === "over";
    await Notifications.scheduleNotificationAsync({
      identifier: `${PREFIX}${n.kind}:${n.id}`,
      content: over
        ? { title: t("wrapTitle", { n: n.n ?? 0 }), body: t("wrapBody", { title: plain(n.title) }), sound: soundOf("reminder") }
        : { title: plain(n.title), body: t("startFirst", { n: MICRO_MIN }), sound: soundOf("reminder"), categoryIdentifier: START_CAT, data: { id: n.id } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.at, ...(Platform.OS === "android" ? { channelId: "zen-reminder" } : {}) },
    });
  }
}

/** Today's blocks that ended unticked past the grace, earliest first: what the Android toast asks about when the app opens (iOS has the notification).
 *  Only said or due blocks: a flexible block Zen placed is no miss when its clock passes. */
export const overdue = (tasks: Task[], now: number): Task[] => {
  const day = new Date(now).setHours(0, 0, 0, 0);
  return tasks.filter((x) => !x.doneAt && !x.deletedAt && (x.fixed || dueOf(x) !== undefined) && x.end !== undefined && x.end >= day && x.end + GRACE <= now).sort((a, b) => a.end! - b.end!);
};

/** A button, as the app acts on it: Để sau moves the task to the next part of a day, Xong ticks it. Bắt đầu only opens the app, which starts the block (the now card). */
export function nudgeAction(id: string, action: NudgeAction, now = Date.now()) {
  if (action === "done") return apply([{ op: "done", target: id }], now);
  if (action === "later") {
    return swipeLater(id, now);
  }
  return Promise.resolve(undefined);
}
