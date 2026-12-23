/** Anonymous usage rows for the sink, in the shape zenflow's v9 evaluation reads: what was created, where the steward
 *  placed it, whether that placement stood (kept), was dragged (moved) or finished (done). No title, note, place or text
 *  leaves the phone; a session is a random id. The sink turns rows into kept %, late %, pace and the rest (sink/src/metrics.ts). */
import { taskKindOf } from "@/shared";
import type { Session, SessionEvent } from "./generated/prisma";
import type { Server } from "./index";
import { LOCAL_USER_ID } from "./index";
import { uuid } from "./prisma/store";
import { validateEv } from "../../sink/src/metrics";

export const POLICY = "v9";
export const EVENTS = ["created", "kept", "moved", "system_move", "done", "deleted", "edited"] as const;
export type TelemetryRow = {
  v: 1; policy: string; install: string; sid: string; e: (typeof EVENTS)[number]; at: number;
  type: string; src: string; kind: string;
  /** When the work arrived (the session was made), its deadline, the start before and after, all epoch seconds. */
  arrival: number; deadline?: number; start?: number; oldStart?: number; dur: number;
  /** system_move only: the plan that made it and why. */
  plan?: string; reason?: string;
};

const sec = (d: Date | string | null | undefined) => (d ? Math.floor(new Date(d).getTime() / 1000) : undefined);
const EVENT: Record<string, TelemetryRow["e"]> = { KEPT: "kept", MOVE: "moved", SYSTEM_MOVE: "system_move", COMPLETE: "done", DELETE: "deleted", EDIT: "edited" };
type Snap = { scheduledStartTime?: string | null; durationMinutes?: number; planId?: string; reason?: string } | null;
// Only work the steward places counts; lectures and exams are the campus's.
const FLEX = new Set(["TASK", "ASSIGNMENT"]);

/** The rows for sessions made and events written since `since` (epoch ms). Pure, so it is tested. */
export function rowsOf(install: string, sessions: Session[], events: SessionEvent[], since: number): TelemetryRow[] {
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const base = (s: Session) => {
    const parent = s.prepForSessionId ? byId.get(s.prepForSessionId)?.type : undefined;
    return { v: 1 as const, policy: POLICY, install, sid: s.id, type: s.type, src: s.source, kind: taskKindOf(s.title, s.type, parent), arrival: sec(s.createdAt)!, deadline: sec(s.deadline), dur: s.durationMinutes };
  };
  const out: TelemetryRow[] = [];
  // one "created" per task: the sittings of a split task share its plan group
  const seen = new Set<string>();
  for (const s of [...sessions].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    if (!FLEX.has(s.type)) continue;
    const task = s.planGroupId ?? s.id;
    if (seen.has(task)) continue;
    seen.add(task); // before the date check: a sitting added after the last send belongs to a task already counted
    if (s.createdAt.getTime() < since) continue;
    out.push({ ...base(s), e: "created", at: sec(s.createdAt)!, start: sec(s.scheduledStartTime) });
  }
  for (const ev of events) {
    const s = ev.sessionId ? byId.get(ev.sessionId) : undefined;
    const e = EVENT[ev.eventType];
    if (!s || !e || ev.occurredAt.getTime() < since || !FLEX.has(s.type)) continue;
    const old = ev.oldSnapshot as Snap, next = ev.newSnapshot as Snap;
    out.push({
      ...base(s), e, at: sec(ev.occurredAt)!,
      start: sec(next?.scheduledStartTime ?? (e === "done" || e === "deleted" ? old?.scheduledStartTime : undefined)),
      oldStart: sec(old?.scheduledStartTime),
      dur: next?.durationMinutes ?? old?.durationMinutes ?? s.durationMinutes,
      ...(e === "system_move" && next?.planId ? { plan: next.planId, reason: next.reason ?? "moved" } : {}),
    });
  }
  return out;
}

export interface Kv { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void> }
const INSTALL = "stats.install", OFF = "stats.optOut", SENT = "stats.sentUntil", LAST = "stats.lastFlush";
const FLUSH_MS = 6 * 3600_000, BATCH = 500, POST_TIMEOUT_MS = 20_000;

export async function installId(kv: Kv): Promise<string> {
  let id = await kv.get(INSTALL);
  if (!id) { id = uuid(); await kv.set(INSTALL, id); } // not `crypto`: Hermes has none
  return id;
}
export const isOptedOut = async (kv: Kv) => (await kv.get(OFF)) === "1";
/** Turning it back on starts from now: what happened while it was off is never sent. */
export async function setOptOut(kv: Kv, off: boolean, now = Date.now()): Promise<void> {
  if (!off && (await isOptedOut(kv))) await kv.set(SENT, String(now));
  await kv.set(OFF, off ? "1" : "0");
}

/** Sends what happened since the last send, at most every 6 hours. The mark moves only once every batch landed; the sink drops repeats. */
export function flushTelemetry(s: Server, kv: Kv, url: string, now = Date.now(), post: typeof fetch = fetch): Promise<number> {
  // One at a time: two first sends at launch would each make an install id.
  return (flying ??= flush(s, kv, url, now, post).finally(() => { flying = undefined; }));
}
let flying: Promise<number> | undefined;

async function flush(s: Server, kv: Kv, url: string, now: number, post: typeof fetch): Promise<number> {
  if (!url || (await isOptedOut(kv))) return 0;
  if (now - Number((await kv.get(LAST)) || 0) < FLUSH_MS) return 0;
  const since = Number((await kv.get(SENT)) || 0);
  const [sessions, events] = await Promise.all([
    s.prisma.session.findMany({ where: { userId: LOCAL_USER_ID } }),
    s.prisma.sessionEvent.findMany({ where: { userId: LOCAL_USER_ID, occurredAt: { gte: new Date(since) } } }),
  ]);
  // The sink refuses a whole batch for one bad row, so a bad row stays here.
  const rows = rowsOf(await installId(kv), sessions, events, since).filter((r) => validateEv(r));
  for (let i = 0; i < rows.length; i += BATCH) {
    if (await isOptedOut(kv)) return i; // turned off while this was running
    const res = await post(`${url.replace(/\/$/, "")}/v`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(rows.slice(i, i + BATCH)), signal: AbortSignal.timeout(POST_TIMEOUT_MS) }).catch(() => null);
    if (!res || (!res.ok && res.status !== 400)) return i; // 400: rows the sink will never take, so not retried
  }
  await kv.set(SENT, String(now));
  await kv.set(LAST, String(now));
  return rows.length;
}
