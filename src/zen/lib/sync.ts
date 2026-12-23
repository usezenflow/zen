// The campus as the kept zen screens (marks, fees, part headers, Shortcuts) see it; the work is in server/campus.ts.
import { localServer } from "@/lib/local-api";
import { ask as campusAsk, type Part } from "@/server/campus";
import type { PortalFeeRow } from "./dlu";
import { type ParsedMarks, tidyMarks } from "./dlu/parse/student";
import * as queue from "./queue";
import * as store from "./store";

export type { Part };

/** Marks last fetched, or null before the first fetch. */
export async function getMarks(): Promise<ParsedMarks | null> {
  const raw = await store.kvGet("marks");
  try { return raw ? tidyMarks(JSON.parse(raw) as ParsedMarks) : null; } catch { return null; }
}

/** Fee lines last fetched, or null before the first fetch. */
export async function getFeeRows(): Promise<PortalFeeRow[] | null> {
  const raw = await store.kvGet("fees.rows");
  try { return raw ? (JSON.parse(raw) as PortalFeeRow[]) : null; } catch { return null; }
}
export const vnd = (n: number) => `${n.toLocaleString("vi-VN").replace(/,/g, ".")} đ`;

const AT: Record<Part, string> = { tt: "sync.tt.at", ex: "sync.exam.at", marks: "marks.at", fees: "fees.at", lms: "sync.last.lms" };
/** When each part last came from the campus. */
export async function partTimes(): Promise<Record<Part, number | null>> {
  const out = {} as Record<Part, number | null>;
  for (const p of Object.keys(AT) as Part[]) { const v = await store.kvGet(AT[p]); out[p] = v ? Number(v) : null; }
  return out;
}

/** A part as the rows show it: running, waiting its turn, or waiting to retry at a time. */
export type PartState = { st: "" | "run" | "wait" | "retry"; at?: number; done?: number; total?: number };
export async function partStates(now = Date.now()): Promise<Record<Part, PartState>> {
  const { jobs, current } = await queue.snapshot();
  const out = {} as Record<Part, PartState>;
  for (const p of Object.keys(AT) as Part[]) {
    const mine = jobs.filter((j) => j.kind === p);
    const run = mine.some((j) => j.key === current), due = mine.some((j) => j.next <= now);
    out[p] = run ? { st: "run" } : due ? { st: "wait" } : mine.length ? { st: "retry", at: Math.min(...mine.map((j) => j.next)) } : { st: "" };
  }
  return out;
}
export const onQueue = queue.onQueue;

/** Queues one part by hand and starts the queue. */
export const ask = async (p: Part) => campusAsk(await localServer(), p);
