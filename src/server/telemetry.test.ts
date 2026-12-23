import { beforeEach, expect, it, vi } from "vitest";
import { validateEv } from "../../sink/src/metrics";
import { Server } from "./index";
import { memoryStorage } from "./prisma/store";
import { flushTelemetry, rowsOf, setOptOut } from "./telemetry";

const kv = () => { const m = new Map<string, string>(); return { get: async (k: string) => m.get(k) ?? null, set: async (k: string, v: string) => void m.set(k, v), m }; };
let s: Server;
beforeEach(async () => { s = await Server.open(memoryStorage()); });

async function aTask(title: string, hours = 48) {
  const res = await s.handle({ method: "POST", path: "/api/v1/sessions", body: { type: "TASK", title, durationMinutes: 60, deadline: new Date(Date.now() + hours * 3600_000).toISOString() } });
  expect(res.status).toBeLessThan(300);
  return (res.data as { data: { sessions?: { id: string }[]; id?: string } }).data;
}

it("sends what was made and moved, every row passes the sink, and none carries text", async () => {
  await aTask("Ôn thi Giải tích ở thư viện");
  const [row] = await s.prisma.session.findMany({ where: { type: "TASK" } });
  await s.handle({ method: "PATCH", path: `/api/v1/sessions/${row.id}`, body: { scheduledStartTime: new Date(row.scheduledStartTime!.getTime() + 3600_000).toISOString() } });
  const rows = rowsOf("3f2a9c10-1b2c-4d3e-8f4a-5b6c7d8e9f01", await s.prisma.session.findMany(), await s.prisma.sessionEvent.findMany(), 0);
  expect(rows.map((r) => r.e)).toEqual(expect.arrayContaining(["created", "moved"]));
  for (const r of rows) {
    expect(validateEv(JSON.parse(JSON.stringify(r)))).not.toBeNull();
    expect(JSON.stringify(r)).not.toMatch(/Giải|thư viện|Ôn/);
  }
});

it("a split task counts as one task made", async () => {
  await aTask("Đồ án", 24 * 7);
  await s.prisma.session.updateMany({ where: { type: "TASK" }, data: { planGroupId: "group-1" } });
  const one = (await s.prisma.session.findMany({ where: { type: "TASK" } }))[0];
  await s.prisma.session.create({ data: { ...one, id: "second-sitting", createdAt: one.createdAt } });
  expect(rowsOf("install-1234", await s.prisma.session.findMany(), [], 0).filter((r) => r.e === "created")).toHaveLength(1);
});

it("flushes every 6 hours, keeps the mark on failure, and sends nothing when opted out", async () => {
  await aTask("Gym");
  const store = kv(), bodies: unknown[][] = [];
  const ok = (async (_: string, init: RequestInit) => { bodies.push(JSON.parse(String(init.body))); return new Response("{}"); }) as typeof fetch;
  const down = (async () => new Response("", { status: 503 })) as typeof fetch;
  const now = Date.now() + 1000;
  expect(await flushTelemetry(s, store, "https://sink.test", now, down)).toBe(0);
  expect(store.m.get("stats.sentUntil")).toBeUndefined();
  expect(await flushTelemetry(s, store, "https://sink.test", now, ok)).toBeGreaterThan(0);
  expect(await flushTelemetry(s, store, "https://sink.test", now + 5 * 3600_000, ok)).toBe(0); // under 6 hours: no send
  await aTask("Báo cáo", 24 * 7);
  await s.prisma.session.updateMany({ where: { title: "Báo cáo" }, data: { createdAt: new Date(now + 5 * 3600_000) } });
  expect(await flushTelemetry(s, store, "https://sink.test", now + 6 * 3600_000, ok)).toBeGreaterThan(0);
  store.m.set("stats.optOut", "1");
  expect(await flushTelemetry(s, store, "https://sink.test", now + 2 * 86400_000, ok)).toBe(0);
  expect(bodies).toHaveLength(2);
});

const sink = () => {
  const rows: { e: string; install: string; dur: number }[] = [];
  return { rows, post: (async (_: string, init: RequestInit) => { rows.push(...JSON.parse(String(init.body))); return new Response("{}"); }) as typeof fetch };
};

it("a sitting added after the last send does not count its task again", async () => {
  await aTask("Đồ án", 24 * 7);
  const [one] = await s.prisma.session.findMany({ where: { type: "TASK" } });
  const since = one.createdAt.getTime() + 1000;
  const late = { ...one, id: "second-sitting", planGroupId: one.id, createdAt: new Date(since + 1000) };
  expect(rowsOf("install-1234", [{ ...one, planGroupId: one.id }, late], [], since)).toEqual([]);
});

it("sends from a phone without a crypto global", async () => {
  await aTask("Gym");
  vi.stubGlobal("crypto", undefined);
  try {
    const { rows, post } = sink();
    expect(await flushTelemetry(s, kv(), "https://sink.test", Date.now() + 1000, post)).toBeGreaterThan(0);
    expect(rows.length).toBeGreaterThan(0);
  } finally { vi.unstubAllGlobals(); }
});

it("two sends at launch are one, under one install id", async () => {
  await aTask("Gym");
  const store = kv(), { rows, post } = sink(), now = Date.now() + 1000;
  await Promise.all([flushTelemetry(s, store, "https://sink.test", now, post), flushTelemetry(s, store, "https://sink.test", now, post)]);
  expect(rows.map((r) => r.install)).toEqual([store.m.get("stats.install")]);
});

it("a row the sink would refuse does not take the batch with it", async () => {
  await aTask("Gym");
  await aTask("Đồ án");
  const [one] = await s.prisma.session.findMany({ where: { title: "Đồ án" } });
  await s.prisma.session.update({ where: { id: one.id }, data: { durationMinutes: 1800 } }); // a task may be 2400 min, a row 1440
  const { rows, post } = sink();
  await flushTelemetry(s, kv(), "https://sink.test", Date.now() + 1000, post);
  expect(rows.length).toBeGreaterThan(0);
  for (const r of rows) expect(validateEv(r)).not.toBeNull();
});

it("what happened while opted out is never sent, even after opting back in", async () => {
  const store = kv(), { rows, post } = sink();
  await setOptOut(store, true);
  await aTask("Gym");
  await setOptOut(store, false, Date.now() + 1000);
  expect(await flushTelemetry(s, store, "https://sink.test", Date.now() + 2000, post)).toBe(0);
  expect(rows).toEqual([]);
});

it("opting out during a send stops the batches still to go", async () => {
  await aTask("Gym");
  const [one] = await s.prisma.session.findMany({ where: { type: "TASK" } });
  for (let i = 0; i < 600; i++) await s.prisma.session.create({ data: { ...one, id: undefined, planGroupId: null } });
  const store = kv();
  let posts = 0;
  const post = (async () => { posts++; await setOptOut(store, true); return new Response("{}"); }) as typeof fetch;
  await flushTelemetry(s, store, "https://sink.test", Date.now() + 1000, post);
  expect(posts).toBe(1);
});
