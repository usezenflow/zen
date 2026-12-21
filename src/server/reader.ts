/** `/nlu/*` on the phone: zen's rule reader in place of zenflow's language model. It reads with what the app knows:
 *  the student's classes and exams (for "the day of my Calculus class") and their marks (a weak course gets longer prep). */
import type { EditFields, ReaderResult, ReaderWC, ReadRequest, EditRequest, SessionWindow } from "@/shared";
import { SESSION_WINDOWS } from "@/shared";
import { affinityOf } from "@/zen/lib/nlu/context";
import { intentOf } from "@/zen/lib/nlu/intent";
import { read } from "@/zen/lib/nlu/reader/reader";
import type { CalDay } from "@/zen/lib/nlu/reader/daypick";
import type { ParsedMarks } from "@/zen/lib/dlu/parse/student";
import * as kv from "@/zen/lib/store";
import type { Session } from "./generated/prisma";
import type { Extension, Route, Server } from "./index";
import { LOCAL_USER_ID } from "./index";

const VN = 7 * 3600_000; // the app's clock is Vietnam's, a flat UTC+7
const wall = (ms: number) => new Date(ms + VN);
const dateOf = (ms: number) => wall(ms).toISOString().slice(0, 10);
const minOf = (ms: number) => { const d = wall(ms); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
export const refOf = (ms: number): ReaderWC => { const d = wall(ms); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes() }; };

/** The next `days` local days, each with its classes and exams. */
export function calendarOf(rows: Pick<Session, "type" | "title" | "scheduledStartTime" | "durationMinutes">[], now: number, days = 14): CalDay[] {
  const fixed = rows.filter((r) => (r.type === "LECTURE" || r.type === "EXAM") && r.scheduledStartTime);
  return Array.from({ length: days }, (_, i) => {
    const date = dateOf(now + i * 86400_000), on = fixed.filter((r) => dateOf(r.scheduledStartTime!.getTime()) === date);
    return {
      date,
      classes: on.filter((r) => r.type === "LECTURE").map((r) => ({ title: r.title, start: minOf(r.scheduledStartTime!.getTime()), end: minOf(r.scheduledStartTime!.getTime() + r.durationMinutes * 60_000) })),
      exams: on.filter((r) => r.type === "EXAM").map((r) => ({ title: r.title, start: minOf(r.scheduledStartTime!.getTime()) })),
    };
  });
}

export async function marks(): Promise<ParsedMarks | null> {
  const raw = await kv.kvGet("marks").catch(() => null);
  try { return raw ? (JSON.parse(raw) as ParsedMarks) : null; } catch { return null; }
}

async function readWith(s: Server, req: ReadRequest, now = Date.now()): Promise<ReaderResult> {
  const rows = await s.prisma.session.findMany({ where: { userId: LOCAL_USER_ID, deleted: false, type: { in: ["LECTURE", "EXAM"] }, scheduledStartTime: { gte: new Date(now - 86400_000), lte: new Date(now + 15 * 86400_000) } } });
  const r = read(String(req.text ?? "").slice(0, 5000), { ref: req.ref ?? refOf(now), source: req.source ?? "typed", hint: req.hint, calendar: calendarOf(rows, now), affinity: affinityOf((await marks())?.marks ?? []) });
  // zen marks a prep it sized with `prep: true`; on the wire `prep` is a model-written plan, which the rule reader has none of
  return { ...r, mentions: r.mentions.filter((m): m is typeof m & { kind: Exclude<typeof m.kind, "dur"> } => m.kind !== "dur"), items: r.items.map(({ prep: _prep, type, windows, ...it }) => ({ ...it, type: type === "PLAN" ? "TASK" : type === "BUSY" ? "DND" : type, windows: windowsOf(windows) })) };
}

// zen's DAWN is zenflow's EARLY_MORNING, its EVENING zenflow's NIGHT
const WINDOW: Record<string, SessionWindow> = { DAWN: "EARLY_MORNING", EVENING: "NIGHT" };
const windowsOf = (ws?: string[]): SessionWindow[] | undefined => ws && [...new Set(ws.map((w) => WINDOW[w] ?? w).filter((w): w is SessionWindow => (SESSION_WINDOWS as readonly string[]).includes(w)))];
const minutesOf = (stamp: string) => Number(stamp.slice(11, 13)) * 60 + Number(stamp.slice(14, 16));

/** One edit line as the fields it changes: a verb ("lùi 30 phút", "thêm 15 phút", "đổi tên …") or a phrase the reader reads ("mai 3h chiều 90 phút"). */
export function editFields(req: EditRequest, now = Date.now()): EditFields {
  const text = String(req.text ?? "").slice(0, 300);
  const out: EditFields = {};
  // "sớm 1 tiếng", "muộn 30p": earlier or later with no verb; read alone it would be a length
  let it = intentOf(/^\s*(sớm|som|muộn|muon|trễ|tre)\b/i.test(text) ? `dời ${text}` : text);
  // the line edits one known session, so it names no target; zen reads a relative move only after one ("lùi họp 30 phút")
  if (it?.verb === "move") {
    const line = /^\s*(sớm|som|muộn|muon|trễ|tre)\b/i.test(text) ? `dời ${text}` : text;
    const i = line.indexOf(it.lead);
    const targeted = i < 0 ? undefined : intentOf(`${line.slice(0, i + it.lead.length)} việc này${line.slice(i + it.lead.length)}`);
    if (targeted?.delta !== undefined) it = targeted;
  }
  if (it?.verb === "move" && it.delta !== undefined) return { shift: { minutes: it.delta } };
  const named = it?.verb === "rename" ? it.rest.replace(/^\s*(thành|thanh|sang|là|la|to)\s+/i, "").trim() : "";
  if (named) return { title: named.slice(0, 60) };
  const item = read(text, { ref: req.ref ?? refOf(now), source: req.source ?? "typed" }).items[0];
  const said = (f: string) => !!item && !item.inferred?.includes(f);
  if ((it?.verb === "extend" || it?.verb === "shorten") && item?.durationMinutes) {
    if (/\bcòn\b|\bcon\b/i.test(it.rest)) out.len = item.durationMinutes;
    else out.by = (it.verb === "extend" ? 1 : -1) * item.durationMinutes;
    return out;
  }
  if (!item) return out;
  if (item.startsAt && said("startsAt")) {
    const day = item.startsAt.slice(0, 10);
    out.range = { from: day };
    if (item.startsAt.length >= 16 && !item.inferred?.includes("time")) out.time = minutesOf(item.startsAt);
  }
  if (item.deadline && said("deadline")) out.deadline = item.deadline;
  if (item.durationMinutes && said("durationMinutes")) out.len = item.durationMinutes;
  if (item.location && said("location")) out.location = item.location;
  if (item.windows?.length) out.windows = windowsOf(item.windows);
  if (item.days?.length) out.days = item.days;
  if (item.clocks?.length) { out.after = minutesOf(`0000-00-00 ${item.clocks[0].from}`); out.before = minutesOf(`0000-00-00 ${item.clocks[0].to}`); }
  if (item.reminderMinutes?.length) out.reminders = item.reminderMinutes.slice(0, 2);
  return out;
}

export const readerRoutes: Extension = (s) => {
  const r = (method: string, path: string, run: Route[2]): Route => [method, new RegExp(`^${path}$`), run];
  return [
    r("POST", "/nlu/read", async ({ body }) => readWith(s, body)),
    r("POST", "/nlu/edit", async ({ body }) => editFields(body)),
    // no model, no quota
    r("GET", "/nlu/usage", async () => ({ day: 0, week: 0 })),
  ];
};
