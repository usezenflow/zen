import * as AppIntents from "expo-app-intents";
import type { Part } from "./sync";

const PART: Record<string, Part> = { syncTt: "tt", syncEx: "ex", syncLms: "lms" };

/** Shortcuts actions land here (the app opens, see app-intents/SyncIntents.swift): queue the part, then clear the invocation. */
export async function handle(pending: AppIntents.AppIntentInvocation[], ask: (p: Part) => Promise<void>, remove: (id: string) => Promise<void>): Promise<void> {
  for (const inv of pending) {
    const p = PART[inv.name];
    if (!p) continue; // not ours: left in the queue
    await ask(p); // ask() dedupes a part already queued, so an at-least-once repeat is harmless
    await remove(inv.id);
  }
}
