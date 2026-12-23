/** The app's server, on the phone: an axios adapter that answers every request from `src/server` instead of the network. */
import { AxiosError, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import * as SQLite from "expo-sqlite";
import { Server } from "@/server";
import type { Storage } from "@/server/prisma/store";
import { campusRoutes } from "@/server/campus";
import { readerRoutes } from "@/server/reader";
import { migrateZen } from "@/server/migrate";
import { PrepProcessor } from "@/server/prep/prep.service";
import { marks } from "@/server/reader";
import { prepMult } from "@/zen/lib/nlu/context";
import { pushWidgets } from "@/zen/lib/widgets";

// Exam prep sized to the student: a course they failed or scored low in gets more, one they did well in less.
PrepProcessor.markMult = async (title) => prepMult(await marks())(title);

/** Rows of every model in one table of `zenflow.db`. */
export function sqliteStorage(name = "zenflow.db"): Storage {
  const db = SQLite.openDatabaseAsync(name).then(async (d) => {
    await d.execAsync("PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS rows (model TEXT NOT NULL, key TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (model, key));");
    return d;
  });
  return {
    async load() { return (await db).getAllAsync<{ model: string; json: string }>("SELECT model, json FROM rows"); },
    async save(puts, dels) {
      const d = await db;
      await d.withTransactionAsync(async () => {
        for (const p of puts) await d.runAsync("INSERT OR REPLACE INTO rows (model, key, json) VALUES (?, ?, ?)", p.model, p.key, p.json);
        for (const x of dels) await d.runAsync("DELETE FROM rows WHERE model = ? AND key = ?", x.model, x.key);
      });
    },
  };
}

let opening: Promise<Server> | null = null;

/** The one server of this app process, opened on first use. */
export function localServer(): Promise<Server> {
  opening ??= Server.open(sqliteStorage(), [campusRoutes, readerRoutes]).then(async (s) => {
    await migrateZen(s).catch((e) => console.warn("zen migration", e));
    return s;
  }).catch((e) => {
    opening = null; // a failed open must not fail every later request
    throw e;
  });
  return opening;
}

const parse = (data: unknown) => {
  if (typeof data !== "string") return data;
  try { return JSON.parse(data); } catch { return data; }
};

/** Answers a request as the HTTP server did: `{ data }` on 2xx, an AxiosError with the response otherwise. */
export const localAdapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
  const url = new URL(config.url ?? "/", "http://local");
  const query: Record<string, unknown> = Object.fromEntries(url.searchParams);
  for (const [k, v] of Object.entries(config.params ?? {})) if (v !== undefined) query[k] = Array.isArray(v) ? v.join(",") : v;
  const server = await localServer();
  const res = await server.handle({ method: (config.method ?? "get").toUpperCase(), path: url.pathname, body: parse(config.data), query });
  if (config.method && config.method.toLowerCase() !== "get" && res.status < 400) pushWidgets(); // debounced
  const response: AxiosResponse = { data: res.data, status: res.status, statusText: String(res.status), headers: {}, config, request: {} };
  if (config.validateStatus ? config.validateStatus(res.status) : res.status < 400) return response;
  throw new AxiosError(`Request failed with status code ${res.status}`, res.status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST, config, {}, response);
};
