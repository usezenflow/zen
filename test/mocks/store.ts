// In-memory stand-in for src/zen/lib/store.ts (expo-sqlite): same exports, Maps instead of tables. `reset()` runs after each test.
import type { Task } from "@/zen/lib/types";

const tasks = new Map<string, Task>();
const kv = new Map<string, string>();

export const reset = () => { tasks.clear(); kv.clear(); };
export const allTasks = async () => [...tasks.values()].map((t) => ({ ...t }));
export const kvGet = async (k: string) => kv.get(k) ?? null;
export const kvSet = async (k: string, v: string) => { kv.set(k, v); };
export const seed = (ts: Task[]) => { for (const t of ts) tasks.set(t.id, { ...t }); };
