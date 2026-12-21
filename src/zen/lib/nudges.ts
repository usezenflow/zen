// The end-of-day nudge: one calm "did you finish?" naming how many blocks are unticked. Silence is never read as a miss.
// Scheduling is kept apart from reminders.ts (its own prefix).
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { plain, t } from "./i18n";
import { GRACE } from "../planner/policy";
import { dueOf } from "../planner/features";
import { soundOf } from "./reminders";
import { allTasks } from "./store";
import type { Task } from "./types";

const PREFIX = "nudge:";

export interface Nudge { id: string; at: number; kind: "over"; title: string; n?: number }
const WRAP_HOUR = 21; // the one "did you finish?" of the day, at once, not after every block

/** One end-of-day "did you finish?" naming how many of today's said or due blocks are still unticked. Nothing else: Zen-placed blocks are passive. */
export function nudgesOf(tasks: Task[], now: number): Nudge[] {
  const wrapAt = new Date(now).setHours(WRAP_HOUR, 0, 0, 0), left = wrapAt > now ? overdue(tasks, wrapAt) : [];
  return left.length ? [{ id: "day", at: wrapAt, kind: "over", title: left[0].title, n: left.length }] : [];
}

/** Replaces the nudges from the store (like pushReminders, which is separate): the caller runs it where reminders are pushed. */
export async function pushNudges(now = Date.now()) {
  if (Platform.OS === "web") return;
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  const want = nudgesOf(await allTasks(), now), ids = new Set(want.map((n) => `${PREFIX}${n.kind}:${n.id}`));
  // Only what is no longer wanted is cancelled: a same-id schedule replaces in place, so a killed app never sits with none.
  for (const n of await Notifications.getAllScheduledNotificationsAsync())
    if (n.identifier.startsWith(PREFIX) && !ids.has(n.identifier)) await Notifications.cancelScheduledNotificationAsync(n.identifier);
  for (const n of want) {
    await Notifications.scheduleNotificationAsync({
      identifier: `${PREFIX}${n.kind}:${n.id}`,
      content: { title: t("wrapTitle", { n: n.n ?? 0 }), body: t("wrapBody", { title: plain(n.title) }), sound: soundOf("reminder") },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.at, ...(Platform.OS === "android" ? { channelId: "zen-reminder" } : {}) },
    });
  }
}

/** Today's blocks that ended unticked past the grace, earliest first: what the Android toast asks about when the app opens (iOS has the notification).
 *  Only plans with a due date: lectures, exams and busy blocks are never ticked, so they are never asked about, and a flexible block Zen placed is no miss when its clock passes. */
export const overdue = (tasks: Task[], now: number): Task[] => {
  const day = new Date(now).setHours(0, 0, 0, 0);
  return tasks.filter((x) => !x.doneAt && !x.deletedAt && !x.fixed && dueOf(x) !== undefined && x.end !== undefined && x.end >= day && x.end + GRACE <= now).sort((a, b) => a.end! - b.end!);
};
