import * as AppIntents from "expo-app-intents";
import { ask } from "@/lib/sync";
import { handle } from "@/lib/intents";

/** Mounted once at the root: runs the Shortcuts "Sync timetable" / "Sync exams" actions. */
export function IntentSync() {
  AppIntents.useAppIntents((pending) => handle(pending, ask, AppIntents.removePendingInvocationAsync).catch(() => {}));
  return null;
}
