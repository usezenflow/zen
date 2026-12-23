import { beforeEach, expect, it, vi } from "vitest";

const keys = new Map<string, string>();
vi.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK: 0,
  getItemAsync: async (k: string) => keys.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void keys.set(k, v),
  deleteItemAsync: async (k: string) => void keys.delete(k),
}));
vi.mock("expo/fetch", () => ({ fetch: () => Promise.reject(new Error("no network in tests")) }));
vi.mock("@/zen/lib/store", () => import("../../test/mocks/store"));
const fetched = vi.hoisted(() => ({ exams: [] as unknown[], login: undefined as Promise<unknown> | undefined }));
vi.mock("@/zen/lib/dlu/client", async (actual) => ({
  ...(await actual<typeof import("@/zen/lib/dlu/client")>()),
  fetchExams: async () => fetched.exams,
  checkLogin: async () => { await fetched.login; return { portal: "ok", lms: "ok", sessions: {} }; },
}));

import { loadCreds, saveCreds } from "@/zen/lib/dlu";
import { _reset as resetQueue } from "@/zen/lib/queue";
import { reset as resetKv } from "../../test/mocks/store";
import { subscribeToSessionMutations } from "@/lib/session-cache";
import { ask, campusRoutes, drain, onForeground } from "./campus";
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
});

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

it("spends the daily cap on the soonest exams", async () => {
  for (const d of [30, 26, 22, 18, 14, 3]) await store(`d${d}`, d);
  await s.writer.queueExamPreps("local", new Date());
  await s.queue.drain();
  const soon = await s.prisma.session.findFirst({ where: { externalKey: "portal:exam:d3" } });
  expect((await preps(soon!.id)).length).toBeGreaterThan(0);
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
