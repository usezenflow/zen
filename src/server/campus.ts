/** The campus connector, on the phone: zen's DLU fetchers and job queue, writing through zenflow's session writer.
 *  Each part is queued in its season (see `schedule`); a drain writes what came, raises the sync digest's notices,
 *  checks clashes, and queues exam prep. Marks and fees stay in zen's key-value store for their screens. */
import type { IntegrationProvider, IntegrationStatus } from "@/shared";
import { checkLogin, clearCreds, fetchExams, fetchFees, fetchLms, fetchMarks, fetchWeek, forget, hasLms, hasPortal, loadCreds, owed, saveCreds, type Creds, type Sessions } from "@/zen/lib/dlu";
import { CampusLoginError, CampusSlowError, fetchName, type Fetched, type Source as CampusSource, type UpstreamItem } from "@/zen/lib/dlu/client";
import { marksNotice } from "@/zen/lib/dlu/marks-notice";
import { type ParsedMarks, tidyMarks } from "@/zen/lib/dlu/parse/student";
import { examMonth, feeMonth, lmsCoverageEnd, marksOpen, resolveTerm, termMondays, termNow } from "@/zen/lib/dlu/season";
import { plain, t } from "@/zen/lib/i18n";
import * as queue from "@/zen/lib/queue";
import * as kv from "@/zen/lib/store";
import { SYNC_STEP_STREAM_EVENT } from "@/shared";
import { notifySessionsMutated } from "@/lib/session-cache";
import type { Extension, Route, Server } from "./index";
import { BadRequestException, ServiceUnavailableException } from "./nest";
import { NotificationsService } from "./notifications/notifications.service";
import { SyncDigest } from "./ingestion/core/sync-digest";
import type { ParsedBlock } from "./ingestion/core/types";
import { LOCAL_USER_ID } from "./index";

const DAY = 24 * 3600_000;
export const API_KEY = process.env.EXPO_PUBLIC_DLU_API_KEY ?? "";
const PORTAL_URL = process.env.EXPO_PUBLIC_DLU_PORTAL_URL || undefined;
const LMS_URL = process.env.EXPO_PUBLIC_DLU_LMS_URL || undefined;

export type Part = "tt" | "ex" | "marks" | "fees" | "lms";
const SRC: Record<Part, CampusSource> = { tt: "portal", ex: "portal", marks: "portal", fees: "portal", lms: "lms" };
const AT: Record<Part, string> = { tt: "sync.tt.at", ex: "sync.exam.at", marks: "marks.at", fees: "fees.at", lms: "sync.last.lms" };
const PROVIDER: Record<CampusSource, IntegrationProvider> = { portal: "PORTAL", lms: "LMS" };
/** Weeks of the timetable asked at every refresh; the rest of the term is asked once a day. */
const NEAR_WEEKS = 5;
/** The assignments the last LMS answer listed as handed in: each is ticked off once, so a session added afterwards stays open. */
const HANDED_IN = "lms.handedIn";
/** The changes of an unfinished drain, not told yet. */
const PENDING = "sync.pending";
const older = async (key: string, now: number) => now - Number((await kv.kvGet(key)) || 0) >= DAY;

/** Which accounts the campus refused; such an account is not asked again until its password is typed again. */
async function refused(): Promise<Set<CampusSource>> {
  const v = await kv.kvGet("sync.loginError");
  return new Set(v === "both" || v === "1" ? ["portal", "lms"] : v === "portal" || v === "lms" ? [v] : []);
}
async function setRefused(src: CampusSource, on: boolean) {
  const cur = await refused();
  if (on) cur.add(src); else cur.delete(src);
  await kv.kvSet("sync.loginError", cur.size === 2 ? "both" : [...cur][0] ?? "");
}

function jobsFor(p: Part, now: number, auto = false, weeks?: number): Omit<queue.Job, "tries" | "next">[] {
  if (p !== "tt") return [{ key: p, kind: p, auto }];
  const next = resolveTerm(now), running = termNow(now); // the next term is asked two weeks early, but the weeks before it are the running one's
  return termMondays(now, next, weeks).map((m) => {
    const term = m < next.start ? running : next;
    return { key: `tt:${m}`, kind: "tt", arg: `${term.academicYear}|${term.semester}|${m}|${term.start}`, auto };
  });
}

/** Queues what is due on its own: the LMS and the whole term's timetable daily, exams in exam months, marks while they land, fees once per fee month. */
export async function schedule(s: Server, now = Date.now()): Promise<void> {
  const c = await loadCreds();
  if (!c) return;
  const bad = await refused(), parts: Part[] = [];
  if (hasLms(c) && !bad.has("lms") && (await older("sync.last.lms", now))) parts.push("lms");
  if (hasPortal(c) && !bad.has("portal")) {
    if (examMonth(now) && (await older("sync.exam.at", now))) parts.push("ex");
    const exams = await s.prisma.session.findMany({ where: { userId: LOCAL_USER_ID, source: "PORTAL", type: "EXAM", deleted: false } });
    if (marksOpen(now, exams.map((x) => x.scheduledStartTime!.getTime() + x.durationMinutes * 60_000)) && (await older("marks.at", now))) parts.push("marks");
    const month = feeMonth(now);
    if (month && (await kv.kvGet("fees.month")) !== month) parts.push("fees");
    // Last: some twenty requests, which the short background run may not finish.
    if (await older("sync.tt.try", now)) {
      parts.push("tt");
      await kv.kvSet("sync.tt.try", String(now));
    }
  }
  await queue.enqueue(parts.flatMap((p) => jobsFor(p, now, true)), now);
}

/** zen's parsed item as zenflow's: an LMS assignment is a `TASK` block there. */
const blockOf = (i: UpstreamItem): ParsedBlock => ({ ...i, type: (i.type as string) === "PLAN" ? "TASK" : i.type } as unknown as ParsedBlock);

type Notice = { eventName: "marks.updated" | "fees.owed" | "login.refused"; title: string; content: string };
interface Acc { digest: SyncDigest; notices: Notice[]; wrote: boolean }

/** A class or exam the campus moved comes back under a new key. The stored row takes that key, so it is changed in place and an exam keeps its prep. */
async function rekeyMoved(s: Server, type: "LECTURE" | "EXAM", items: Fetched, now: number) {
  if (items.skipped?.includes(`portal:${type.toLowerCase()}`)) return; // one not listed may be the row that could not be read
  const keys = items.map((i) => i.externalKey);
  const stored = new Set((await s.prisma.session.findMany({ where: { userId: LOCAL_USER_ID, externalKey: { in: keys } } })).map((r) => r.externalKey));
  const coming = items.filter((i) => i.scheduledStartTime.getTime() > now);
  const week = items.window && { gte: new Date(items.window[0]), lt: new Date(items.window[1]) };
  const gone = await s.prisma.session.findMany({
    where: { userId: LOCAL_USER_ID, source: "PORTAL", type, deleted: false, completedAt: null, lastMovedAt: null, externalKey: { not: null, notIn: [...keys, ...(items.skipped ?? [])] }, scheduledStartTime: { gt: new Date(now), ...week } },
    orderBy: { scheduledStartTime: "asc" },
  });
  // The same section first; then the same name, for one whose section changed. Two rows that both lack a section are not the same.
  for (const by of ["scheduleStudyUnitId", "title"] as const) for (const i of coming) {
    const at = stored.has(i.externalKey) || !i[by] ? -1 : gone.findIndex((r) => r[by] === i[by]);
    if (at < 0) continue;
    const [row] = gone.splice(at, 1);
    stored.add(i.externalKey);
    await s.prisma.session.update({ where: { id: row.id }, data: { externalKey: i.externalKey, scheduleStudyUnitId: i.scheduleStudyUnitId } });
  }
}

/** An account's synced rows not over with. The first sitting holds an assignment's key: done or deleted, it still stands for the open ones of its plan. */
async function openRows(s: Server, src: CampusSource) {
  const of = { userId: LOCAL_USER_ID, source: PROVIDER[src] };
  const live = await s.prisma.session.findMany({ where: { ...of, deleted: false, completedAt: null } });
  const plans = new Set(live.map((r) => r.planGroupId));
  const keyed = await s.prisma.session.findMany({ where: { ...of, externalKey: { not: null }, prepForSessionId: null } });
  return keyed.filter((r) => (!r.deleted && !r.completedAt) || (r.planGroupId && plans.has(r.planGroupId)));
}

/** The due dates, by key, of the assignments with an open sitting. */
async function openAssignments(s: Server): Promise<Map<string, number>> {
  const rows = await openRows(s, "lms");
  return new Map(rows.flatMap((r) => (r.type === "ASSIGNMENT" && r.deadline ? [[r.externalKey!, r.deadline.getTime()]] : [])));
}

async function handedIn(): Promise<Set<string>> {
  return new Set(JSON.parse((await kv.kvGet(HANDED_IN)) || "[]") as string[]);
}

const submittedKeys = (items: Fetched) => items.filter((i) => i.submitted).map((i) => i.externalKey);

/** Ticks off every open sitting of the assignments newly handed in on the LMS. */
async function tickSubmitted(s: Server, items: Fetched, now: number) {
  const known = await handedIn(), fresh = submittedKeys(items).filter((k) => !known.has(k));
  const rows = await s.prisma.session.findMany({ where: { userId: LOCAL_USER_ID, type: "ASSIGNMENT", externalKey: { in: fresh } } });
  const { count } = await s.prisma.session.updateMany({
    where: { userId: LOCAL_USER_ID, deleted: false, completedAt: null, OR: [{ id: { in: rows.map((r) => r.id) } }, { planGroupId: { in: rows.flatMap((r) => r.planGroupId ?? []) } }] },
    data: { completedAt: new Date(now), detached: true },
  });
  if (count) notifySessionsMutated(); // no notice follows, so the screens are told here
}

/** Soft-deletes what a clean answer no longer lists: only future items of the parts asked, and of lectures only the fetched week's. */
async function retire(s: Server, src: CampusSource, items: Fetched, digest: SyncDigest, now: number) {
  const seen = new Set(items.map((i) => i.externalKey)), failed = new Set(items.failed);
  if (failed.has(src)) return;
  const skipped = (key: string) => (items.skipped ?? []).some((p) => key === p || key.startsWith(`${p}:`));
  const outside = (key: string, at: number) => !!items.window && key.startsWith("portal:lecture:") && (at < items.window[0] || at >= items.window[1]);
  const lmsEnd = lmsCoverageEnd(now);
  const gone = (await openRows(s, src)).filter((r) => {
    const key = r.externalKey!;
    if (seen.has(key) || skipped(key)) return false;
    const at = (r.type === "ASSIGNMENT" || r.type === "TASK" ? r.deadline : r.scheduledStartTime)?.getTime();
    return at !== undefined && at > now && !outside(key, at) && (src !== "lms" || at < lmsEnd);
  });
  await s.writer.softDeleteSessions(LOCAL_USER_ID, PROVIDER[src], gone, digest);
}

/** Runs one job: fetch, write what came. Throws to be retried; a refused login drops that account's jobs. */
async function run(s: Server, j: queue.Job, acc: Acc): Promise<void> {
  const c = await loadCreds();
  const p = j.kind as Part, src = SRC[p];
  if (!c || !(src === "portal" ? hasPortal : hasLms)(c)) return;
  const now = Date.now(), out: Sessions = {};
  let fetched: Fetched | undefined;
  try {
    if (p === "tt") {
      const [academicYear, semester, monday, start] = (j.arg ?? "").split("|");
      fetched = await fetchWeek(c, { academicYear, semester: semester as "HK01", start }, monday, now, out);
    } else if (p === "ex") fetched = await fetchExams(c, now, out);
    else if (p === "lms") fetched = await fetchLms(c, now, out, await openAssignments(s), await handedIn());
    else if (p === "marks") {
      const prev = await kv.kvGet("marks"), fresh = await fetchMarks(c, out), next = JSON.stringify(fresh);
      await kv.kvSet("marks", next);
      let old: ParsedMarks | null = null;
      try { old = prev ? tidyMarks(JSON.parse(prev)) : null; } catch { /* a damaged copy: nothing to compare with */ }
      // Compared tidied, so an update that only cleans names never says marks changed.
      if (old && JSON.stringify(old) !== next) {
        const n = marksNotice(old, fresh);
        acc.notices.push({ eventName: "marks.updated", title: plain(n.title), content: plain(n.sub ?? "") });
      }
    } else {
      const rows = await fetchFees(c, out);
      await kv.kvSet("fees.rows", JSON.stringify(rows));
      const month = feeMonth(now);
      if (month) await kv.kvSet("fees.month", month);
      const n = owed(rows);
      if (j.auto && n > 0) acc.notices.push({ eventName: "fees.owed", title: plain(t("feesOwed")), content: plain(t("feesOwedSub", { amount: `${n.toLocaleString("vi-VN").replace(/,/g, ".")} đ` })) });
    }
  } catch (e) {
    if (!(e instanceof CampusLoginError)) throw e;
    if (!(await refused()).has(src)) acc.notices.push({ eventName: "login.refused", title: plain(t(src === "portal" ? "noticeLoginPortal" : "noticeLoginLms")), content: plain(t("noticeLoginSub")) });
    await setRefused(src, true);
    await queue.dropWhere((x) => SRC[x.kind as Part] === src);
    return;
  } finally {
    if (out.portalToken || out.lmsSession) { const cur = await loadCreds(); if (cur) await saveCreds({ ...cur, ...out }); }
  }
  await setRefused(src, false);
  for (const k of [AT[p], "sync.last", `sync.last.${src}`]) await kv.kvSet(k, String(now));
  NotificationsService.emit(SYNC_STEP_STREAM_EVENT, { step: p === "tt" ? "timetable" : p === "ex" ? "exams" : "courses", ok: true });
  if (!fetched) return;
  const cur = await loadCreds(); // disconnected while fetching: its items must not come back
  if (!cur || !(src === "portal" ? hasPortal : hasLms)(cur)) return;
  await s.serial(async () => {
    for (const i of fetched!) if (i.scheduleStudyUnitId && (i.examCredits != null || i.examFormat != null))
      await s.prisma.portalSection.upsert({ where: { scheduleStudyUnitId: i.scheduleStudyUnitId }, create: { credits: i.examCredits ?? null, examFormat: i.examFormat ?? null }, update: { ...(i.examCredits != null ? { credits: i.examCredits } : {}), ...(i.examFormat != null ? { examFormat: i.examFormat } : {}) } });
    for (const i of fetched!) if (i.lmsCourse) await s.prisma.lmsCourse.upsert({ where: { lmsCourseId: i.lmsCourse.lmsCourseId }, create: { fullName: i.lmsCourse.fullName }, update: { fullName: i.lmsCourse.fullName } });
    if (src === "portal") await rekeyMoved(s, p === "tt" ? "LECTURE" : "EXAM", fetched!, now);
    else await tickSubmitted(s, fetched!, now);
    await s.writer.upsertAll(LOCAL_USER_ID, PROVIDER[src], fetched!.map(blockOf), acc.digest);
    await retire(s, src, fetched!, acc.digest, now);
  });
  if (src === "lms") {
    await s.prisma.store.flush(); // the ticks first: one lost after this list is saved would never be made again
    await kv.kvSet(HANDED_IN, JSON.stringify(submittedKeys(fetched!)));
  }
  acc.wrote = true;
}

/** Queues the parts whose last answer is older than `ttl`, for connected accounts not refused; exams only in exam months. */
async function refresh(now: number, parts: Part[], ttl: number): Promise<void> {
  const c = await loadCreds();
  if (!c) return;
  const bad = await refused(), due: Part[] = [];
  for (const p of parts) {
    const src = SRC[p];
    if (!(src === "portal" ? hasPortal : hasLms)(c) || bad.has(src) || (p === "ex" && !examMonth(now))) continue;
    if (now - Number((await kv.kvGet(AT[p])) || 0) >= ttl) due.push(p);
  }
  if (due.length) await queue.enqueue(due.flatMap((p) => jobsFor(p, now, true, NEAR_WEEKS)), now);
}

/** Queues one part by hand (a tap, a Shortcut) and starts the queue. */
export async function ask(s: Server, p: Part): Promise<void> {
  await queue.enqueue(jobsFor(p, Date.now()));
  void drain(s).catch(() => {});
}

/** App open: the clock's work, as the background run may never come; then what is older than 30 min is asked again, and what is due in its season. */
export async function onForeground(s: Server, now = Date.now()): Promise<void> {
  const had = await s.prisma.sessionEvent.count();
  await s.tick(new Date(now));
  if ((await s.prisma.sessionEvent.count()) !== had) notifySessionsMutated(); // a sitting missed on an earlier day may have moved
  await refresh(now, ["tt", "ex", "lms"], 30 * 60_000);
  await schedule(s, now);
  void drain(s).catch(() => {});
}

/** The background run: the clock's work (kept settles, the steward), then the campus within iOS's ~30 s. */
export async function inBackground(s: Server, now = Date.now()): Promise<void> {
  await s.tick(new Date(now));
  await refresh(now, ["tt", "lms"], 15 * 60_000);
  await schedule(s, now);
  await Promise.race([drain(s, { budget: 20_000 }), new Promise((r) => setTimeout(r, 25_000))]);
}

let draining: Promise<void> | undefined;
/** One waiting retry: each drain replaces it, or every return to the app would add another. */
let retry: ReturnType<typeof setTimeout> | undefined;

/** Plans prep for every stored exam that never had any: one a killed run left, one whose job failed. */
async function prepExams(s: Server): Promise<void> {
  const size = async () => (await s.prisma.session.count()) + (await s.prisma.sessionEvent.count()); // a replan only moves rows
  const had = await size();
  await s.serial(() => s.writer.queueExamPreps(LOCAL_USER_ID, new Date()));
  await s.queue.drain();
  if ((await size()) !== had) notifySessionsMutated(); // no notice follows the prep, so the screens are told here
}

/** A new drain's account of what changed, starting with what a drain cut short by the app closing left untold. */
async function untold(): Promise<Acc> {
  try {
    const left = JSON.parse((await kv.kvGet(PENDING)) || "null");
    if (left) return { digest: SyncDigest.from(left.digest), notices: left.notices, wrote: true };
  } catch (e) { console.warn("campus: untold changes lost", e); }
  return { digest: new SyncDigest(new Date()), notices: [], wrote: false };
}

/** Works the campus queue until nothing is due (or `budget` ms passed), then lands one digest: notices and clash checks. Exam prep is
 *  planned before the fetches, which may be slow or never come, and again after them for the exams they brought. */
export function drain(s: Server, opts: { budget?: number } = {}): Promise<void> {
  return (draining ??= (async () => {
    const acc = await untold();
    await prepExams(s);
    await queue.work(async (j) => {
      await run(s, j, acc);
      // Before the job leaves the queue: the app may be closed at any week of the term.
      await s.prisma.store.flush();
      if (acc.digest.size || acc.notices.length) await kv.kvSet(PENDING, JSON.stringify({ digest: acc.digest, notices: acc.notices }));
    }, opts.budget);
    await s.serial(async () => {
      if (acc.wrote) await s.writer.flush(LOCAL_USER_ID, acc.digest, new Date());
      for (const n of acc.notices) await s.writer.raise(LOCAL_USER_ID, { ...n, sessionId: null, eventEndsAt: null, materializeSession: false });
    });
    await s.prisma.store.flush();
    await kv.kvSet(PENDING, "");
    await prepExams(s);
    await s.prisma.store.flush();
    const next = await queue.nextDue();
    clearTimeout(retry);
    if (next !== null) retry = setTimeout(() => void drain(s).catch(() => {}), Math.max(1000, next - Date.now()));
  })().finally(() => { draining = undefined; }));
}

/** Queues every part of an account now and waits a few seconds for the first answers; the rest goes on behind. */
export async function syncNow(s: Server, only?: CampusSource): Promise<void> {
  const now = Date.now();
  const parts: Part[] = only === "lms" ? ["lms"] : only === "portal" ? ["ex", "tt", "marks", "fees"] : ["ex", "lms", "tt", "marks", "fees"];
  const near = parts.flatMap((p) => jobsFor(p, now, false, NEAR_WEEKS)), rest = parts.includes("tt") ? jobsFor("tt", now) : [];
  await queue.enqueue([...near, ...rest], now); // a week in both is queued once, at its first place
  await Promise.race([drain(s), new Promise((r) => setTimeout(r, 8_000))]);
}

async function status(src: CampusSource): Promise<IntegrationStatus> {
  const c = await loadCreds();
  const connected = !!c && (src === "portal" ? hasPortal : hasLms)(c);
  const at = await kv.kvGet(`sync.last.${src}`), bad = (await refused()).has(src);
  const iso = at ? new Date(Number(at)).toISOString() : null;
  return { provider: PROVIDER[src], connected, lastSyncedAt: iso, lastSyncStatus: iso ? (bad ? "FAILED" : "COMPLETED") : null, lastSuccessAt: bad ? null : iso, failing: connected && bad };
}

const srcOf = (provider: string): CampusSource => {
  if (provider === "PORTAL") return "portal";
  if (provider === "LMS") return "lms";
  throw new BadRequestException("Unsupported provider");
};

/** Checks the typed password with a live login and saves it only when the campus did not refuse it. The login waits on the campus outside the server lock. */
async function connect(s: Server, src: CampusSource, username: string, password: string): Promise<IntegrationStatus> {
  const old = await loadCreds();
  const studentId = username.trim() || old?.studentId || "";
  const merge = (was: Creds | null): Creds => {
    const base: Creds = was && was.studentId === studentId ? was : { studentId, password: "", portalApiKey: API_KEY, portalUrl: PORTAL_URL, lmsUrl: LMS_URL };
    return src === "portal" ? { ...base, password, portalToken: undefined } : { ...base, lmsPassword: password, lmsOff: false, lmsSession: undefined };
  };
  const typed = merge(old);
  const r = await checkLogin({ ...typed, password: src === "portal" ? password : "", lmsPassword: src === "lms" ? password : undefined });
  const got = r[src];
  if (got === "wrong") throw new BadRequestException("Check your student ID and password.");
  if (got !== "ok") throw new ServiceUnavailableException("Couldn't reach DLU to verify your account. Please try again in a moment.");
  // Settings' profile card and the connect sheets read the student from the user.
  const token = src === "portal" ? r.sessions.portalToken?.t : undefined;
  const name = token ? await fetchName(typed, token).catch(() => null) : null;
  await s.serial(async () => {
    await saveCreds(merge(await loadCreds())); // read again: the other account may have connected meanwhile
    await setRefused(src, false);
    await s.prisma.user.update({ where: { id: LOCAL_USER_ID }, data: { email: `${studentId}@dlu.edu.vn`, ...(name ? { name } : {}) } });
  });
  void syncNow(s, src).catch(() => {});
  return status(src);
}

/** Forgets one account. Once both are gone, everything the campus gave (its sessions and their prep) goes too. */
async function disconnect(s: Server, src: CampusSource): Promise<IntegrationStatus> {
  const c = await loadCreds();
  await queue.dropWhere((j) => SRC[j.kind as Part] === src);
  const left = c ? forget(c, src) : null;
  if (left && (hasPortal(left) || hasLms(left))) await saveCreds(left);
  else {
    await clearCreds();
    // a route already holds the server lock
    const rows = await s.prisma.session.findMany({ where: { userId: LOCAL_USER_ID, source: { in: ["PORTAL", "LMS"] }, deleted: false } });
    const ids = rows.map((r) => r.id);
    await s.prisma.session.updateMany({ where: { OR: [{ id: { in: ids } }, { prepForSessionId: { in: ids } }] }, data: { deleted: true, externalKey: null } }); // the key is freed, so a reconnect writes them again; what the student deleted keeps its own
    await s.prisma.user.update({ where: { id: LOCAL_USER_ID }, data: { email: "me@zen.local", name: "" } });
    for (const k of ["tt.first", "marks", "fees.rows", "sync.last", "sync.last.portal", "sync.last.lms", "sync.tt.at", "sync.tt.try", "sync.exam.at", "marks.at", "fees.at", "fees.month", HANDED_IN, PENDING]) await kv.kvSet(k, "");
  }
  await kv.kvSet(`sync.last.${src}`, "");
  await setRefused(src, false);
  return status(src);
}

export const campusRoutes: Extension = (s) => {
  const r = (method: string, path: string, run: Route[2], free?: true): Route => [method, new RegExp(`^${path}$`), run, free];
  return [
    r("GET", "/integrations", async () => ({ integrations: [await status("lms"), await status("portal")] }), true),
    r("POST", "/integrations", async ({ body }) => connect(s, srcOf(body.provider), String(body.username ?? ""), String(body.password ?? "")), true),
    r("PATCH", "/integrations/([^/]+)", async ({ body, p }) => connect(s, srcOf(p[0]), String(body.username ?? ""), String(body.password ?? "")), true),
    r("DELETE", "/integrations/([^/]+)", async ({ p }) => disconnect(s, srcOf(p[0]))),
    // The sync runs outside the request lock: its writes take the lock themselves.
    r("POST", "/integrations/([^/]+)/sync", async ({ p }) => { void syncNow(s, srcOf(p[0])).catch((e) => console.warn("campus sync", e)); return { ...(await status(srcOf(p[0]))), syncPending: true }; }),
  ];
};

export { CampusSlowError };
