/** Once, on the first open after the upgrade: the student's own open tasks from zen's old store become sessions.
 *  Campus items are not copied: the sync is reset so they come back fresh from the campus. Old zen.db is left on disk, untouched. */
import type { Task } from "@/zen/lib/types";
import * as kv from "@/zen/lib/store";
import type { CreateSessionDto } from "./sessions/dto/session.dto";
import type { Server } from "./index";
import type { Session } from "./generated/prisma";

const DONE = "migrated.zenflow";
const iso = (ms?: number) => (ms === undefined ? undefined : new Date(ms).toISOString());

/** The session a zen task becomes, or null for what is not the student's own open work. Pure, so it is tested. */
export function sessionOf(t: Task, kids: Task[], now: number): CreateSessionDto | null {
  if (t.source !== "user" || t.parentId || t.forId || t.doneAt || t.deletedAt) return null;
  const left = Math.max(15, Math.round((t.effort - (t.workedMin ?? 0)) / 15) * 15);
  const base = { type: "TASK" as const, title: t.title.slice(0, 200), note: t.note ?? null, location: t.location ?? null, durationMinutes: left, ...(t.effortGuessed && { durationGuessed: true }) };
  if (t.fixed === "busy") {
    if (t.start === undefined || t.end === undefined || t.end <= now) return null;
    return { ...base, durationMinutes: Math.max(15, Math.round((t.end - t.start) / 60_000 / 15) * 15), scheduledStartTime: iso(t.start), rrule: t.rrule ?? null };
  }
  if (t.fixed) return null;
  // A whole task keeps the time it had; a split one is planned again.
  const keep = !kids.length && t.start !== undefined && t.start > now;
  return { ...base, deadline: iso(t.deadline), notBefore: iso(t.notBefore) ?? null, rrule: t.rrule ?? null, ...(keep ? { scheduledStartTime: iso(t.start) } : {}) };
}

export async function migrateZen(s: Server, now = Date.now()): Promise<number> {
  if (await kv.kvGet(DONE)) return 0;
  const all = await kv.allTasks();
  const kids = new Map<string, Task[]>();
  for (const t of all) if (t.parentId) kids.set(t.parentId, [...(kids.get(t.parentId) ?? []), t]);
  const series = new Set<string>();
  let n = 0;
  await s.serial(async () => {
    const user = await s.user();
    // A run killed before DONE was set left its sessions behind: count each once instead of importing it again. Deleted ones count too.
    const groups = new Map<string, Session[]>();
    for (const r of await s.prisma.session.findMany({ where: { userId: user.id, source: "USER" } })) {
      const g = r.seriesId ?? r.planGroupId ?? r.id;
      groups.set(g, [...(groups.get(g) ?? []), r]);
    }
    const had = [...groups.values()];
    for (const t of all.sort((a, b) => (a.start ?? a.deadline ?? 0) - (b.start ?? b.deadline ?? 0))) {
      if (t.seriesId && series.has(t.seriesId)) continue; // a repeat said once: its first open occurrence carries the rule
      try { // around sessionOf too: one row with a bad date must not stop the rest
        const dto = sessionOf(t, kids.get(t.id) ?? [], now);
        if (!dto) continue;
        if (t.seriesId) series.add(t.seriesId);
        const i = had.findIndex((g) => g.some((r) => r.title === dto.title && (!dto.deadline || r.deadline?.toISOString() === dto.deadline)));
        if (i >= 0) { had.splice(i, 1); continue; }
        await s.sessions.create(dto, user, new Date(now)); n++;
      } catch (e) { console.warn("zen migration skipped a task", e); }
    }
  });
  // Campus items come back through the sync: ask every part again.
  for (const k of ["sync.tt.try", "sync.exam.at", "sync.last.lms", "marks.at"]) await kv.kvSet(k, "");
  await s.prisma.store.flush();
  await kv.kvSet(DONE, String(now));
  return n;
}
