// zen's old on-device database. Now it keeps only the campus key-values (marks, fees, sync times); its task table is read once,
// by server/migrate.ts, and otherwise left as it was.
import * as SQLite from "expo-sqlite";
import type { Task } from "./types";

let db: Promise<SQLite.SQLiteDatabase> | undefined;
const open = () =>
  (db ??= (async () => {
    const d = await SQLite.openDatabaseAsync("zen.db");
    await d.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, title TEXT, vec BLOB, kind TEXT, effort REAL,
        deadline REAL, notBefore REAL, rrule TEXT, start REAL, "end" REAL, doneAt REAL, meta TEXT);
      CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT);`);
    return d;
  })().catch((e) => { db = undefined; throw e; })); // a failed open must not be cached for good

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const nul = <T,>(v: T | null): T | undefined => (v === null ? undefined : v);
/** One damaged row must not stop the whole upgrade. */
const metaOf = (raw: string | null) => { try { return JSON.parse(raw ?? "{}"); } catch { return {}; } };
const fromRow = (r: Row): Task => ({
  ...metaOf(r.meta),
  id: r.id, title: r.title, kind: r.kind, effort: r.effort,
  deadline: nul(r.deadline), notBefore: nul(r.notBefore), rrule: nul(r.rrule), start: nul(r.start), end: nul(r.end),
  doneAt: nul(r.doneAt),
});

/** Every task zen kept before the upgrade. */
export async function allTasks(): Promise<Task[]> {
  return (await (await open()).getAllAsync<Row>("SELECT * FROM tasks")).map(fromRow);
}

export async function kvGet(key: string): Promise<string | null> {
  return (await (await open()).getFirstAsync<Row>("SELECT value FROM kv WHERE key=?", [key]))?.value ?? null;
}
export async function kvSet(key: string, value: string) {
  await (await open()).runAsync("INSERT OR REPLACE INTO kv(key,value) VALUES(?,?)", [key, value]);
}
