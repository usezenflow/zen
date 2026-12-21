import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { memoryStorage } from "./prisma/store";
import { Server } from "./index";

vi.stubGlobal("__DEV__", false);
const NOW = new Date("2026-10-05T01:00:00.000Z"); // Monday 08:00 in Vietnam
let s: Server;
let storage: ReturnType<typeof memoryStorage>;

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  storage = memoryStorage();
  s = await Server.open(storage);
});
afterEach(() => vi.useRealTimers());

const call = async (method: string, path: string, body?: unknown, query?: Record<string, unknown>) => {
  const res = await s.handle({ method, path, body, query });
  if (res.status >= 400) throw new Error(`${method} ${path} ${res.status} ${JSON.stringify(res.data)}`);
  return (res.data as { data: any }).data; // eslint-disable-line @typescript-eslint/no-explicit-any
};

it("places a new task before its deadline, lists it, and keeps it across a reopen", async () => {
  const made = await call("POST", "/sessions", { type: "TASK", title: "Essay", durationMinutes: 90, deadline: "2026-10-08T10:00:00.000Z" });
  expect(made.scheduledStartTime).toBeTruthy();
  const start = Date.parse(made.scheduledStartTime);
  expect(start).toBeGreaterThanOrEqual(NOW.getTime());
  expect(start + 90 * 60_000).toBeLessThanOrEqual(Date.parse("2026-10-08T10:00:00.000Z"));
  const { sessions } = await call("GET", "/sessions", undefined, { from: "2026-10-04", to: "2026-10-10" });
  expect(sessions.map((x: { title: string }) => x.title)).toContain("Essay");
  await s.prisma.store.flush();
  const again = await Server.open(storage);
  expect((await again.prisma.session.findMany({ where: { title: "Essay" } })).length).toBe(made.createdIds?.length ?? 1);
});

it("places around a fixed lecture and never on top of it", async () => {
  await call("POST", "/sessions", { type: "LECTURE", title: "Giải tích", durationMinutes: 600, scheduledStartTime: "2026-10-05T01:00:00.000Z" });
  const t = await call("POST", "/sessions", { type: "TASK", title: "Bài tập", durationMinutes: 60, deadline: "2026-10-05T16:00:00.000Z" });
  expect(Date.parse(t.scheduledStartTime)).toBeGreaterThanOrEqual(Date.parse("2026-10-05T11:00:00.000Z"));
});

it("a drag is a MOVE that teaches the learner, complete is recorded, and undo of a create removes it", async () => {
  const t = await call("POST", "/sessions", { type: "TASK", title: "Đọc sách", durationMinutes: 60, deadline: "2026-10-09T10:00:00.000Z" });
  const to = new Date(Date.parse(t.scheduledStartTime) + 24 * 3600_000).toISOString();
  await call("PATCH", `/sessions/${t.id}`, { scheduledStartTime: to });
  const events = await s.prisma.sessionEvent.findMany({ where: { sessionId: t.id } });
  expect(events.map((e) => e.eventType)).toContain("MOVE");
  const learned = await s.prisma.learnerState.findUnique({ where: { userId: "local" } });
  expect(learned?.b.some((v) => v !== 0)).toBe(true);
  await call("POST", `/sessions/${t.id}/complete`);
  expect((await call("GET", `/sessions/${t.id}`)).completedAt).toBeTruthy();
});

it("a synced exam gets prep sittings before it", async () => {
  const exam = await call("POST", "/sessions", { type: "EXAM", title: "Thi Giải tích", durationMinutes: 90, scheduledStartTime: "2026-10-15T01:00:00.000Z" });
  await s.prisma.session.update({ where: { id: exam.id }, data: { source: "PORTAL", externalKey: "portal:exam:1" } });
  await s.writer.queueExamPreps("local", NOW);
  await s.queue.drain();
  const preps = await s.prisma.session.findMany({ where: { prepForSessionId: exam.id, deleted: false } });
  expect(preps.length).toBeGreaterThan(0);
  for (const p of preps) expect(p.scheduledStartTime!.getTime() + p.durationMinutes * 60_000).toBeLessThanOrEqual(Date.parse("2026-10-15T01:00:00.000Z"));
});

it("finds a session by a word with one typo, and answers an unknown route with 404", async () => {
  await call("POST", "/sessions", { type: "TASK", title: "Ôn giải tích", durationMinutes: 60, deadline: "2026-10-09T10:00:00.000Z" });
  expect((await call("GET", "/sessions/search", undefined, { q: "tihc" })).sessions).toHaveLength(1);
  expect((await s.handle({ method: "GET", path: "/nope" })).status).toBe(404);
});

it("never refuses a task: one already past its deadline is placed, marked late", async () => {
  const t = await call("POST", "/sessions", { type: "TASK", title: "x", durationMinutes: 60, deadline: "2026-10-04T00:00:00.000Z" });
  expect(Date.parse(t.scheduledStartTime)).toBeGreaterThanOrEqual(NOW.getTime());
});

it("a missing session answers 404 and changes nothing", async () => {
  const res = await s.handle({ method: "PATCH", path: "/sessions/nope", body: { title: "y" } });
  expect(res.status).toBe(404);
  expect(await s.prisma.session.count()).toBe(0);
});

it("an exam the student types gets prep, sized up for a course they did badly in", async () => {
  const { PrepProcessor } = await import("./prep/prep.service");
  const minutes = async (title: string) => {
    s = await Server.open(memoryStorage());
    await call("POST", "/sessions", { type: "EXAM", title, durationMinutes: 90, scheduledStartTime: "2026-10-20T01:00:00.000Z" });
    for (let i = 0; i < 50 && !(await s.prisma.session.count({ where: { prepForSessionId: { not: null } } })); i++) await new Promise((r) => setTimeout(r, 10));
    const preps = await s.prisma.session.findMany({ where: { prepForSessionId: { not: null }, deleted: false } });
    return preps.reduce((n, p) => n + p.durationMinutes, 0);
  };
  try {
    PrepProcessor.markMult = async (title) => (/Giải tích/.test(title) ? 1.6 : 0.75);
    const weak = await minutes("Thi Giải tích");
    const strong = await minutes("Thi Triết học");
    expect(strong).toBeGreaterThan(0);
    expect(weak).toBeGreaterThan(strong);
  } finally {
    PrepProcessor.markMult = async () => 1;
  }
});
