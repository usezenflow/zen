import { afterEach, beforeEach, expect, it, vi } from "vitest";

const keys = new Map<string, string>();
vi.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK: 0,
  getItemAsync: async (k: string) => keys.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void keys.set(k, v),
  deleteItemAsync: async (k: string) => void keys.delete(k),
}));
vi.mock("expo/fetch", () => ({ fetch: () => Promise.reject(new Error("no network in tests")) }));
vi.mock("@/zen/lib/store", () => import("../../test/mocks/store"));
const fetched = vi.hoisted(() => ({ exams: [] as unknown[], login: undefined as Promise<unknown> | undefined, lms: [] as unknown[], week: (_monday: string, _semester: string): unknown[] => [], skipped: [] as string[], mondays: [] as string[], calls: [] as string[], open: undefined as ReadonlyMap<string, number> | undefined, handedIn: undefined as ReadonlySet<string> | undefined }));
vi.mock("@/zen/lib/dlu/client", async (actual) => ({
  ...(await actual<typeof import("@/zen/lib/dlu/client")>()),
  fetchExams: async () => { fetched.calls.push("ex"); return fetched.exams; },
  fetchMarks: async () => { fetched.calls.push("marks"); throw new Error("no marks in tests"); },
  fetchFees: async () => { fetched.calls.push("fees"); throw new Error("no fees in tests"); },
  fetchLms: async (_c: unknown, _now: number, _out: unknown, open: ReadonlyMap<string, number>, handedIn: ReadonlySet<string>) => { Object.assign(fetched, { open, handedIn }); return Object.assign([...fetched.lms], { failed: ["portal"], skipped: fetched.skipped }); },
  fetchWeek: async (_c: unknown, term: { semester: string; start?: string }, monday: string) => {
    fetched.mondays.push(monday); fetched.calls.push(`${term.semester} ${monday}`);
    const list = await fetched.week(monday, term.semester);
    const from = vnMidnight(monday), lo = Math.max(from, term.start ? vnMidnight(term.start) : from); // as the real one
    return Object.assign([...list], { failed: ["lms"], skipped: ["portal:exam", ...fetched.skipped], window: [lo, Math.max(lo, from + 7 * 86400_000)] });
  },
  checkLogin: async () => { await fetched.login; return { portal: "ok", lms: "ok", sessions: {} }; },
}));

import { loadCreds, saveCreds } from "@/zen/lib/dlu";
import { vnMidnight } from "@/zen/lib/dlu/season";
import { _reset as resetQueue, snapshot } from "@/zen/lib/queue";
import { kvGet, kvSet, reset as resetKv } from "../../test/mocks/store";
import { subscribeToSessionMutations } from "@/lib/session-cache";
import { ask, campusRoutes, drain, onForeground, syncNow } from "./campus";
import { Server } from "./index";
import { memoryStorage } from "./prisma/store";

const DAY = 86400_000;
const exam = (id: string, at: number) => ({ externalKey: `portal:exam:${id}`, title: `Exam ${id}`, type: "EXAM", scheduledStartTime: new Date(at), durationMinutes: 90, location: "A1", note: null, scheduleStudyUnitId: `u${id}` });
const live = async (s: Server) => (await s.prisma.session.findMany({ where: { type: "EXAM", deleted: false } })).map((r) => r.externalKey).sort();

let s: Server;
beforeEach(async () => {
  keys.clear(); resetKv(); resetQueue();
  s = await Server.open(memoryStorage());
  await saveCreds({ studentId: "1", password: "p", portalApiKey: "k" });
  Object.assign(fetched, { lms: [], week: () => [], skipped: [], mondays: [], calls: [] });
});
afterEach(() => { vi.useRealTimers(); });

it("writes the exams a fetch brings, preps them, and retires only a future one the next clean fetch drops", async () => {
  const now = Date.now();
  fetched.exams = Object.assign([exam("a", now + 5 * DAY), exam("b", now + 9 * DAY), exam("old", now - 2 * DAY)], {});
  await ask(s, "ex");
  await drain(s);
  expect(await live(s)).toEqual(["portal:exam:a", "portal:exam:b", "portal:exam:old"]);
  expect(await s.prisma.session.count({ where: { prepForSessionId: { not: null }, deleted: false } })).toBeGreaterThan(0);

  // b and the past exam are gone from the answer: b is retired with its prep, the past one stays as history
  fetched.exams = Object.assign([exam("a", now + 5 * DAY)], {});
  await ask(s, "ex");
  await drain(s);
  expect(await live(s)).toEqual(["portal:exam:a", "portal:exam:old"]);
  const b = await s.prisma.session.findFirst({ where: { title: "Exam b" } });
  expect(await s.prisma.session.count({ where: { prepForSessionId: b!.id, deleted: false } })).toBe(0);
});

it("an exam the portal lists again under a new id is the same exam, moved, with its prep", async () => {
  const now = Date.now();
  fetched.exams = [exam("a", now + 9 * DAY)];
  await ask(s, "ex");
  await drain(s);
  const a = await s.prisma.session.findFirst({ where: { externalKey: "portal:exam:a" } });
  fetched.exams = [{ ...exam("a2", now + 12 * DAY), title: "Exam a", scheduleStudyUnitId: "ua" }];
  await ask(s, "ex");
  await drain(s);
  expect(await live(s)).toEqual(["portal:exam:a2"]);
  expect(await s.prisma.session.findFirst({ where: { externalKey: "portal:exam:a2" } })).toMatchObject({ id: a!.id, scheduledStartTime: new Date(now + 12 * DAY) });
  expect(await s.prisma.session.count({ where: { prepForSessionId: a!.id, deleted: false } })).toBeGreaterThan(0);
  expect((await s.prisma.notification.findMany({})).filter((n) => /removed/.test(n.title))).toEqual([]);
});

it("an LMS quiz whose close is past the fetched months stays", async () => {
  await saveCreds({ studentId: "1", password: "p", portalApiKey: "k", lmsPassword: "q" });
  fetched.lms = [{ ...exam("q", Date.now() + 5 * DAY), externalKey: "lms:quiz:5", scheduleStudyUnitId: undefined }];
  await ask(s, "lms");
  await drain(s);
  Object.assign(fetched, { lms: [], skipped: ["lms:quiz:5"] });
  await ask(s, "lms");
  await drain(s);
  expect(await live(s)).toEqual(["lms:quiz:5"]);
});

it("a source the fetch did not reach removes nothing", async () => {
  const now = Date.now();
  fetched.exams = Object.assign([exam("a", now + 5 * DAY)], {});
  await ask(s, "ex");
  await drain(s);
  fetched.exams = Object.assign([], { failed: ["portal"] });
  await ask(s, "ex");
  await drain(s);
  expect(await live(s)).toEqual(["portal:exam:a"]);
});

it("an exam the campus lists again comes back, one the student deleted does not", async () => {
  const both = () => Object.assign([exam("a", Date.now() + 5 * DAY), exam("b", Date.now() + 9 * DAY)], {});
  const sync = async (list: unknown[]) => { fetched.exams = list; await ask(s, "ex"); await drain(s); };
  await sync(both());
  const a = await s.prisma.session.findFirst({ where: { externalKey: "portal:exam:a" } });
  await s.handle({ method: "DELETE", path: `/sessions/${a!.id}` });
  await sync(Object.assign([], {}));
  expect(await live(s)).toEqual([]);
  await sync(both());
  expect(await live(s)).toEqual(["portal:exam:b"]);
});

it("disconnecting then connecting again brings the campus items back", async () => {
  s = await Server.open(memoryStorage(), [campusRoutes]);
  fetched.exams = Object.assign([exam("a", Date.now() + 5 * DAY)], {});
  await ask(s, "ex");
  await drain(s);
  expect((await s.handle({ method: "DELETE", path: "/integrations/PORTAL" })).status).toBe(200);
  expect(await live(s)).toEqual([]);
  await saveCreds({ studentId: "1", password: "p", portalApiKey: "k" });
  await ask(s, "ex");
  await drain(s);
  expect(await live(s)).toEqual(["portal:exam:a"]);
});

/** An exam an earlier run stored without its prep. */
const store = (id: string, days: number) => s.prisma.session.create({ data: { ...exam(id, Date.now() + days * DAY), userId: "local", source: "PORTAL" } as never });
const preps = (id?: string) => s.prisma.session.findMany({ where: { prepForSessionId: id ?? { not: null }, deleted: false } });

it("preps a stored exam on app open with nothing fetched, once, and never again after the student deletes it", async () => {
  keys.clear(); // no account answers: no fetch writes anything
  const x = await store("kept", 9);
  await onForeground(s);
  await drain(s);
  const made = (await preps(x.id)).map((r) => r.id).sort();
  expect(made.length).toBeGreaterThan(0);

  await drain(s);
  expect((await preps(x.id)).map((r) => r.id).sort()).toEqual(made);

  for (const id of made) await s.handle({ method: "DELETE", path: `/sessions/${id}` });
  await drain(s);
  expect(await preps(x.id)).toEqual([]);
});

it("moves a task missed on an earlier day when the app opens, and tells the screens", async () => {
  keys.clear();
  const at = Date.now() - 2 * DAY;
  const row = await s.prisma.session.create({ data: { userId: "local", type: "TASK", source: "USER", title: "Essay", durationMinutes: 60, createdAt: new Date(at - DAY), scheduledStartTime: new Date(at), deadline: new Date(Date.now() + 5 * DAY) } as never });
  let seen = 0;
  const off = subscribeToSessionMutations(() => { seen++; });
  await onForeground(s);
  off();
  const moved = (await s.prisma.session.findUnique({ where: { id: row.id } }))!;
  expect(moved.scheduledStartTime!.getTime()).toBeGreaterThan(Date.now());
  expect(seen).toBeGreaterThan(0);
  await drain(s);
});

it("preps a stored exam before a campus that hangs", async () => {
  const x = await store("kept", 9);
  let answer!: (v: unknown[]) => void;
  fetched.exams = new Promise<unknown[]>((r) => { answer = r; }) as never;
  await ask(s, "ex");
  await vi.waitFor(async () => expect((await preps(x.id)).length).toBeGreaterThan(0));
  answer(Object.assign([], { failed: ["portal"] }));
  await drain(s);
});

it("tells the screens once the prep of a synced exam is written", async () => {
  let seen = 0;
  const off = subscribeToSessionMutations(() => { seen = [...s.prisma.store.rows("session")].filter((r) => r.prepForSessionId).length; });
  fetched.exams = Object.assign([exam("a", Date.now() + 9 * DAY)], {});
  await ask(s, "ex");
  await drain(s);
  off();
  expect(seen).toBeGreaterThan(0);
  expect(seen).toBe((await preps()).length);
});

it("preps seven exams of one sync at once, soonest first", async () => {
  for (const d of [30, 26, 22, 18, 14, 9, 3]) await store(`d${d}`, d);
  const planned = vi.spyOn(s.prep, "planFor");
  await s.writer.queueExamPreps("local", new Date());
  await s.queue.drain();
  const days = planned.mock.calls.map(([, p]) => Math.round((p.deadline.getTime() - Date.now()) / DAY));
  expect(days).toEqual([3, 9, 14, 18, 22, 26, 30]);
  expect(new Set((await preps()).map((r) => r.prepForSessionId)).size).toBe(7);
});

it("answers other requests while a login waits on the campus, and keeps both accounts connected at once", async () => {
  s = await Server.open(memoryStorage(), [campusRoutes]);
  let answer!: () => void;
  fetched.login = new Promise<void>((r) => { answer = r; });
  const connect = (provider: string, password: string) => s.handle({ method: "POST", path: "/integrations", body: { provider, username: "1", password } });
  const both = [connect("PORTAL", "new"), connect("LMS", "q")];
  expect((await s.handle({ method: "GET", path: "/notifications" })).status).toBe(200);
  answer();
  expect((await Promise.all(both)).map((r) => r.status)).toEqual([200, 200]);
  expect(await loadCreds()).toMatchObject({ password: "new", lmsPassword: "q" });
  fetched.login = undefined;
  await drain(s);
});

it("shows no raw payment link on a fee notice, old rows included", async () => {
  const { localizeNotification } = await import("./notifications/localize-notification");
  expect(localizeNotification({ eventName: "fees.owed", title: "Học phí", content: "Còn 4.500.000 đ https://e-bills.vn/pay/dlu?customer=1" }, "vi").content).toBe("Còn 4.500.000 đ");
});

const HOUR = 3600_000;
/** Thu 31/12/2026 10:00 VN, in the first week of HK2. */
const HK2 = Date.UTC(2026, 11, 31, 3);

it("asks every week of the term once a day and by hand, and only the next five in between", async () => {
  const asked = async (at: number, open: () => Promise<void> = () => onForeground(s)) => { vi.setSystemTime(at); fetched.mondays = []; await open(); await drain(s); return fetched.mondays; };
  const term = await asked(HK2);
  expect([term[0], term.at(-1), term.length]).toEqual(["2026-12-28", "2027-05-24", 22]);
  expect(await asked(HK2 + HOUR)).toEqual(term.slice(0, 5));
  expect(await asked(HK2 + 2 * HOUR, () => ask(s, "tt"))).toEqual(term);
  expect(await asked(HK2 + 25 * HOUR)).toEqual(term);
});

/** A class of section `unit` on 4-10/1/2027, `day` 0 being Monday; its key holds the day and period, as the portal's does. */
const lecture = (unit: string, day: number, period = 1) => ({ externalKey: `portal:lecture:${unit}:${day}:${period}`, title: `Course ${unit}`, type: "LECTURE", scheduledStartTime: new Date(vnMidnight("2027-01-04") + day * DAY + (6 + period) * HOUR), durationMinutes: 90, location: "A1", note: null, scheduleStudyUnitId: unit });
const syncWeek = async (...list: unknown[]) => { fetched.week = (m) => (m === "2027-01-04" ? list : []); await ask(s, "tt"); await drain(s); };
const classes = async () => new Map((await s.prisma.session.findMany({ where: { type: "LECTURE", deleted: false } })).map((r) => [r.title, r]));
const titles = async () => (await s.prisma.notification.findMany({})).map((n) => n.title);

it("a class that changed period or day is a change of the same class, not one deleted and one added", async () => {
  vi.setSystemTime(HK2);
  await syncWeek(lecture("a", 0), lecture("b", 1), lecture("c", 2));
  const before = await classes();
  await syncWeek(lecture("a", 0, 7), lecture("b", 3), lecture("d", 4)); // a: another period, b: another day, c: cancelled, d: new
  const after = await classes();
  expect([...after.keys()].sort()).toEqual(["Course a", "Course b", "Course d"]);
  expect(after.get("Course a")).toMatchObject({ id: before.get("Course a")!.id, scheduledStartTime: lecture("a", 0, 7).scheduledStartTime });
  expect(after.get("Course b")).toMatchObject({ id: before.get("Course b")!.id, scheduledStartTime: lecture("b", 3).scheduledStartTime });
  expect(await titles()).toContain("1 new lecture, 2 lecture changes, 1 lecture removed");
});

it("the next term's timetable, asked two weeks early, deletes no class of the term still running", async () => {
  vi.setSystemTime(Date.UTC(2026, 11, 15, 3));
  const last = { ...lecture("old", 0), scheduledStartTime: new Date(vnMidnight("2026-12-22") + 7 * HOUR) };
  await s.prisma.session.create({ data: { ...last, userId: "local", source: "PORTAL" } as never });
  fetched.week = (m, semester) => (semester === "HK01" && m === "2026-12-21" ? [{ ...last, location: "B2" }] : m === "2027-01-04" ? [lecture("a", 0)] : []);
  await ask(s, "tt"); await drain(s);
  expect(fetched.calls.slice(0, 3)).toEqual(["HK01 2026-12-14", "HK01 2026-12-21", "HK02 2026-12-28"]); // the last weeks are asked of the term they belong to
  expect([...(await classes()).keys()].sort()).toEqual(["Course a", "Course old"]);
  expect((await classes()).get("Course old")!.location).toBe("B2");
  expect(await titles()).toEqual(["1 new lecture, 1 lecture change"]);
});

it("an extra class next to a row the parser could not read is a new one", async () => {
  vi.setSystemTime(HK2);
  await syncWeek(lecture("a", 0));
  fetched.skipped = ["portal:lecture"];
  await syncWeek(lecture("a", 3));
  expect(await s.prisma.session.count({ where: { type: "LECTURE", deleted: false } })).toBe(2);
});

const assignment = (n: number, due: Date) => ({ externalKey: `lms:assign:${n}`, title: `Báo cáo ${n}`, type: "PLAN", scheduledStartTime: due, durationMinutes: 0, location: null, note: null, url: "", description: null, lmsCourse: null, submitted: false });
const syncLms = async (...items: unknown[]) => { fetched.lms = items; await ask(s, "lms"); await drain(s); };
const sittings = () => s.prisma.session.findMany({ where: { type: "ASSIGNMENT", deleted: false }, orderBy: { scheduledStartTime: "asc" } });
const withLms = () => saveCreds({ studentId: "1", password: "p", portalApiKey: "k", lmsPassword: "q" });

it("ticks off every sitting of an assignment handed in on the LMS, with no notice", async () => {
  await saveCreds({ studentId: "1", password: "p", portalApiKey: "k", lmsPassword: "q" });
  const due = new Date(Date.now() + 9 * DAY);
  const report = assignment(1, due), sync = syncLms;
  await sync(report);
  const open = await sittings(), told = await titles();
  expect(open.length).toBeGreaterThan(1);
  expect(open.every((r) => !r.completedAt)).toBe(true);

  let seen = 0;
  const off = subscribeToSessionMutations(() => { seen++; });
  await sync({ ...report, submitted: true, scheduledStartTime: new Date(+due + DAY) }); // a due date moved after the hand-in plans nothing again
  off();
  const done = await sittings();
  expect(done.map((r) => r.id).sort()).toEqual(open.map((r) => r.id).sort());
  expect(done.every((r) => r.completedAt)).toBe(true);
  expect(await titles()).toEqual(told);
  expect(seen).toBeGreaterThan(0);
});

it.each([["open", {}], ["done", { completedAt: new Date() }], ["deleted", { deleted: true }]])("an assignment the teacher removed goes with its whole plan, its first sitting being %s", async (_, first) => {
  await withLms();
  const due = new Date(Date.now() + 9 * DAY), stays = assignment(2, due);
  await syncLms(assignment(1, due), stays);
  const key = await s.prisma.session.findFirst({ where: { externalKey: "lms:assign:1" } });
  await s.prisma.session.update({ where: { id: key!.id }, data: first });
  await syncLms(stays);
  expect(new Set((await sittings()).map((r) => r.planGroupId))).toEqual(new Set([(await s.prisma.session.findFirst({ where: { externalKey: "lms:assign:2" } }))!.planGroupId]));
  await syncLms(stays);
  expect((await titles()).filter((n) => /removed/.test(n))).toEqual(["An assignment removed"]);
});

it("an assignment all done stays when the teacher removes it", async () => {
  await withLms();
  const one = assignment(1, new Date(Date.now() + 9 * DAY));
  await syncLms(one);
  await syncLms({ ...one, submitted: true });
  const n = (await sittings()).length;
  await syncLms();
  expect(await sittings()).toHaveLength(n);
  expect((await titles()).filter((x) => /removed/.test(x))).toEqual([]);
});

it("ticks off the rest of a plan whose first sitting the student deleted, seen only after the deadline", async () => {
  await withLms();
  const one = assignment(1, new Date(Date.now() + 3 * DAY));
  await syncLms(one);
  const [first, ...rest] = await sittings();
  await s.prisma.session.update({ where: { id: first.id }, data: { deleted: true } });
  expect(rest.length).toBeGreaterThan(0);
  vi.setSystemTime(+one.scheduledStartTime + HOUR);
  await syncLms({ ...one, submitted: true });
  expect(fetched.open).toEqual(new Map([["lms:assign:1", +one.scheduledStartTime]])); // so the fetch knows what to look for
  expect((await sittings()).every((r) => r.completedAt)).toBe(true);
  await syncLms();
  expect([fetched.open, fetched.handedIn]).toEqual([new Map(), new Set(["lms:assign:1"])]);
});

it.each([["begun", () => ({ scheduledStartTime: new Date(Date.now() - HOUR) }), 0], ["moved by the student", () => ({ lastMovedAt: new Date() }), 1]])("a moved deadline is told once when a sitting was %s", async (_, change, at) => {
  await withLms();
  const one = assignment(1, new Date(Date.now() + 9 * DAY)), later = new Date(+one.scheduledStartTime + 3 * DAY);
  await syncLms(one);
  await s.prisma.session.update({ where: { id: (await sittings())[at].id }, data: change() });
  for (let k = 0; k < 3; k++) await syncLms({ ...one, scheduledStartTime: later });
  expect((await titles()).filter((n) => /change/.test(n))).toEqual(["An assignment change"]);
  expect((await sittings()).every((r) => +r.deadline! === +later)).toBe(true);
});

it("two exams with no section are two exams: the new one does not take the cancelled one's prep", async () => {
  const now = Date.now(), bare = (id: string, days: number) => ({ ...exam(id, now + days * DAY), scheduleStudyUnitId: null });
  fetched.exams = [bare("math", 9)];
  await ask(s, "ex"); await drain(s);
  const math = await s.prisma.session.findFirst({ where: { externalKey: "portal:exam:math" } });
  fetched.exams = [bare("art", 20)];
  await ask(s, "ex"); await drain(s);
  const art = await s.prisma.session.findFirst({ where: { externalKey: "portal:exam:art" } });
  expect(art!.id).not.toBe(math!.id);
  expect(await s.prisma.session.count({ where: { prepForSessionId: math!.id, deleted: false } })).toBe(0);
  expect(await titles()).toContain("1 new exam, 1 exam removed");
});

it("a past exam listed late does not take the row of a cancelled coming one", async () => {
  const now = Date.now(), of = (id: string, days: number) => ({ ...exam(id, now + days * DAY), scheduleStudyUnitId: "u" });
  fetched.exams = [of("final", 9)];
  await ask(s, "ex"); await drain(s);
  const final = await s.prisma.session.findFirst({ where: { externalKey: "portal:exam:final" } });
  fetched.exams = [of("midterm", -9)];
  await ask(s, "ex"); await drain(s);
  expect(await s.prisma.session.count({ where: { prepForSessionId: final!.id, deleted: false } })).toBe(0);
});

it("an exam whose row could not be read stays, and another of its section is a new one", async () => {
  const now = Date.now(), of = (id: string, days: number) => ({ ...exam(id, now + days * DAY), scheduleStudyUnitId: "u" });
  fetched.exams = [of("a", 9)];
  await ask(s, "ex"); await drain(s);
  fetched.exams = Object.assign([of("b", 12)], { skipped: ["portal:lecture", "portal:exam:a"] });
  await ask(s, "ex"); await drain(s);
  expect(await live(s)).toEqual(["portal:exam:a", "portal:exam:b"]);
});

it("of two sections with one name, the one that moved keeps its row and the cancelled one goes", async () => {
  vi.setSystemTime(HK2);
  const physics = (unit: string, day: number) => ({ ...lecture(unit, day), title: "Physics" });
  await syncWeek(physics("lab", 1), physics("lec", 2));
  const lec = await s.prisma.session.findFirst({ where: { scheduleStudyUnitId: "lec" } });
  await syncWeek(physics("lec", 4));
  expect((await s.prisma.session.findMany({ where: { type: "LECTURE", deleted: false } })).map((r) => r.id)).toEqual([lec!.id]);
});

it("a slot the portal lists twice is one class, and the week is done", async () => {
  vi.setSystemTime(HK2);
  await syncWeek(lecture("a", 0), lecture("a", 2));
  await syncWeek(lecture("a", 4), lecture("a", 4));
  expect((await snapshot()).jobs).toEqual([]);
  expect((await s.prisma.session.findMany({ where: { type: "LECTURE", deleted: false } })).map((r) => r.externalKey)).toEqual(["portal:lecture:a:4:1"]);
});

it("when one of a section's two classes in a week is cancelled, the other is untouched", async () => {
  vi.setSystemTime(HK2);
  await syncWeek(lecture("a", 0), lecture("a", 2));
  const stays = await s.prisma.session.findFirst({ where: { externalKey: "portal:lecture:a:2:1" } });
  await syncWeek(lecture("a", 2));
  expect((await s.prisma.session.findMany({ where: { type: "LECTURE", deleted: false } })).map((r) => r.id)).toEqual([stays!.id]);
  expect(await titles()).toContain("A lecture removed");
});

it("an extra class this week leaves next week's class of the section alone", async () => {
  vi.setSystemTime(HK2);
  const weeks = (first: unknown[]) => { fetched.week = (m) => (m === "2027-01-04" ? first : m === "2027-01-11" ? [lecture("a", 7)] : []); };
  weeks([]); await ask(s, "tt"); await drain(s);
  const next = await s.prisma.session.findFirst({ where: { externalKey: "portal:lecture:a:7:1" } });
  weeks([lecture("a", 3)]); await ask(s, "tt"); await drain(s);
  const rows = await s.prisma.session.findMany({ where: { type: "LECTURE", deleted: false }, orderBy: { scheduledStartTime: "asc" } });
  expect(rows.map((r) => r.externalKey)).toEqual(["portal:lecture:a:3:1", "portal:lecture:a:7:1"]);
  expect(rows[1].id).toBe(next!.id);
});

it("a class the student moved goes to the campus's new time once the campus moves it too", async () => {
  vi.setSystemTime(HK2);
  await syncWeek(lecture("a", 0));
  await s.prisma.session.updateMany({ where: { type: "LECTURE" }, data: { scheduledStartTime: lecture("a", 5).scheduledStartTime, lastMovedAt: new Date(HK2) } });
  await syncWeek(lecture("a", 2));
  expect((await classes()).get("Course a")!.scheduledStartTime).toEqual(lecture("a", 2).scheduledStartTime);
});

it.each([["later", 0, 8], ["earlier", 8, 0]])("a class moved to a week %s is told as one change", async (_, from, to) => {
  vi.setSystemTime(HK2);
  const at = (day: number) => { fetched.week = (m) => (m === (day < 7 ? "2027-01-04" : "2027-01-11") ? [lecture("a", day)] : []); };
  at(from); await ask(s, "tt"); await drain(s);
  at(to); await ask(s, "tt"); await drain(s);
  expect(await titles()).toEqual(["A new lecture", "A lecture change"]);
  expect((await classes()).get("Course a")!.scheduledStartTime).toEqual(lecture("a", to).scheduledStartTime);
});

it("a sync by hand asks the coming weeks, marks and fees before the rest of the term", async () => {
  vi.setSystemTime(HK2);
  await syncNow(s, "portal"); await drain(s);
  expect(fetched.calls.slice(0, 9)).toEqual(["ex", "HK02 2026-12-28", "HK02 2027-01-04", "HK02 2027-01-11", "HK02 2027-01-18", "HK02 2027-01-25", "marks", "fees", "HK02 2027-02-01"]);
  expect(fetched.mondays).toHaveLength(22);
});

it("closing the app mid-sync loses neither the classes written so far nor their notice", async () => {
  vi.setSystemTime(HK2);
  const disk = memoryStorage();
  s = await Server.open(disk);
  let kept = "", rows = 0;
  fetched.week = (m) => (m === "2027-01-04" ? [lecture("a", 0)] : []);
  const list = fetched.week;
  fetched.week = ((m: string, semester: string) => (m === "2027-01-11" ? (async () => { kept = (await kvGet("sync.pending")) ?? ""; rows = [...disk.rows.values()].filter((r) => r.includes("Course a")).length; return []; })() : list(m, semester))) as typeof fetched.week;
  await ask(s, "tt"); await drain(s);
  expect(rows).toBe(1); // on disk before the next week is asked
  expect(await kvGet("sync.pending")).toBe(""); // told, so not told again
  await s.prisma.notification.deleteMany({});
  await kvSet("sync.pending", kept); // as the closed app left it
  await drain(s);
  expect(await titles()).toEqual(["A new lecture"]);
  await drain(s);
  expect(await titles()).toEqual(["A new lecture"]);
});

it("an assignment handed in before the app first saw it is not planned", async () => {
  await withLms();
  await syncLms({ ...assignment(1, new Date(Date.now() + 9 * DAY)), submitted: true });
  expect([await sittings(), await titles()]).toEqual([[], []]);
});

it("ticks a hand-in off once: a session added afterwards stays open, until it is withdrawn and handed in again", async () => {
  await withLms();
  const one = assignment(1, new Date(Date.now() + 9 * DAY)), done = { ...one, submitted: true };
  await syncLms(one);
  await syncLms(done);
  const first = (await sittings())[0];
  const extra = await s.prisma.session.create({ data: { title: "Polish", type: "TASK", source: "USER", userId: "local", durationMinutes: 30, planGroupId: first.planGroupId, scheduledStartTime: new Date(Date.now() + DAY), deadline: one.scheduledStartTime } as never });
  const open = async () => !(await s.prisma.session.findUnique({ where: { id: extra.id } }))!.completedAt;
  await syncLms(done);
  expect(await open()).toBe(true);
  await syncLms(one);
  await syncLms(done);
  expect(await open()).toBe(false);
});

it("a hand-in counts as ticked off only once the tick is on disk", async () => {
  const disk = memoryStorage();
  s = await Server.open(disk);
  await withLms();
  const one = assignment(1, new Date(Date.now() + 9 * DAY));
  await syncLms(one);
  vi.spyOn(s.writer, "upsertAll").mockImplementationOnce(async () => { throw new Error("app closed here"); });
  fetched.lms = [{ ...one, submitted: true }];
  await ask(s, "lms"); await drain(s);
  expect(await kvGet("lms.handedIn")).toBe("[]"); // the next sync ticks it again
  await syncLms({ ...one, submitted: true });
  expect(await kvGet("lms.handedIn")).toBe('["lms:assign:1"]');
  expect((await sittings()).every((r) => r.completedAt)).toBe(true);
});

const minutes = async () => (await sittings()).reduce((n, r) => n + r.durationMinutes, 0);
const keyed = () => s.prisma.session.findFirst({ where: { externalKey: "lms:assign:1", deleted: false } });
const finish = (id: string, data: object = {}) => s.prisma.session.update({ where: { id }, data: { completedAt: new Date(), detached: true, ...data } });

it("a moved deadline plans only the work not yet done, however often it moves", async () => {
  await withLms();
  const one = assignment(1, new Date(Date.now() + 9 * DAY)), later = { ...one, scheduledStartTime: new Date(+one.scheduledStartTime + 3 * DAY) };
  await syncLms(one);
  const [first, second] = await sittings();
  await finish(first.id);
  await s.prisma.session.update({ where: { id: second.id }, data: { detached: true } }); // put off by hand: it stays
  for (const at of [later, one, later]) {
    await syncLms(at);
    expect(await minutes()).toBe(540);
    expect((await sittings()).map((r) => r.id)).toEqual(expect.arrayContaining([first.id, second.id]));
    expect((await keyed())?.id).toBeTruthy();
  }
  const fresh = (await sittings()).filter((r) => r.id !== first.id && r.id !== second.id);
  expect(fresh.map((r) => r.title).filter((t) => t.startsWith("Lập dàn ý"))).toEqual([]);
});

it("a sitting the student added to an assignment survives its moved deadline", async () => {
  await withLms();
  const one = assignment(1, new Date(Date.now() + 9 * DAY));
  await syncLms(one);
  const [{ planGroupId }] = await sittings();
  const own = await s.prisma.session.create({ data: { userId: "local", type: "TASK", source: "USER", title: "Extra", durationMinutes: 60, planGroupId, scheduledStartTime: new Date(Date.now() + 2 * DAY), deadline: one.scheduledStartTime } as never });
  await syncLms({ ...one, scheduledStartTime: new Date(+one.scheduledStartTime + 3 * DAY) });
  expect((await s.prisma.session.findUnique({ where: { id: own.id } }))?.deleted).toBe(false);
});

it("a moved deadline with nothing left to do writes nothing, and the next sync still knows the assignment", async () => {
  await withLms();
  const one = assignment(1, new Date(Date.now() + 9 * DAY));
  await syncLms(one);
  const anchor = (await keyed())!, other = (await sittings()).find((r) => r.id !== anchor.id)!;
  await finish(other.id, { durationMinutes: 540 }); // the anchor is still ahead and open
  for (const days of [3, 3, 5]) {
    await syncLms({ ...one, scheduledStartTime: new Date(+one.scheduledStartTime + days * DAY) });
    expect((await sittings()).map((r) => r.id)).toEqual([other.id]);
    expect((await keyed())?.id).toBe(other.id);
  }
});

it("a replan cut short is made again by the next sync, for the same work", async () => {
  await withLms();
  const one = assignment(1, new Date(Date.now() + 9 * DAY)), later = { ...one, scheduledStartTime: new Date(+one.scheduledStartTime + 3 * DAY) };
  await syncLms(one);
  const first = (await sittings())[0];
  await finish(first.id);
  vi.spyOn(s.scheduler, "plan").mockRejectedValueOnce(new Error("app closed here"));
  await syncLms(later);
  expect(await minutes()).toBeLessThan(540);
  await syncLms(later);
  expect(await minutes()).toBe(540);
  expect((await sittings()).every((r) => +r.deadline! === +later.scheduledStartTime)).toBe(true);
});

const quiz = (title: string, due: number) => ({ ...exam("w", due), externalKey: "lms:quiz:7", title, scheduleStudyUnitId: undefined });
const prepped = async () => (await preps()).map((r) => r.durationMinutes);

it("a synced weekly quiz gets one hour of prep, and keeps it when its date moves", async () => {
  await withLms();
  const due = Date.now() + 9 * DAY;
  await syncLms(quiz("Quiz tuần 3", due));
  expect(await prepped()).toEqual([60]);
  expect((await preps())[0].title).toMatch(/^(Ôn|Review) Quiz tuần 3$/);
  await syncLms(quiz("Quiz tuần 3", due + 3 * DAY));
  expect(await prepped()).toEqual([60]);
  expect(+(await preps())[0].deadline!).toBe(due + 3 * DAY - 12 * HOUR);
});

it("a synced quiz named as a midterm keeps the exam size", async () => {
  await withLms();
  await syncLms(quiz("Kiểm tra giữa kỳ", Date.now() + 9 * DAY));
  expect((await prepped()).reduce((a, b) => a + b, 0)).toBe(360);
});

it("a portal exam keeps the exam size, whatever its title says", async () => {
  fetched.exams = [{ ...exam("a", Date.now() + 9 * DAY), title: "Quiz tuần 3" }];
  await ask(s, "ex");
  await drain(s);
  expect((await prepped()).reduce((a, b) => a + b, 0)).toBe(360);
});
