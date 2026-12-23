import * as AppIntents from "expo-app-intents";
import { handle } from "@/zen/lib/intents";
import { ask } from "@/zen/lib/sync";

/** Mounted once at the root: runs the Shortcuts "Sync timetable" / "Sync exams" actions. */
export function useIntentSync(): void {
	AppIntents.useAppIntents((pending) => handle(pending, ask, AppIntents.removePendingInvocationAsync).catch(() => {}));
}
