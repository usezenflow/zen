import { beforeEach, expect, it } from "vitest";
import { validateEv } from "../../sink/src/metrics";
import { Server } from "./index";
import { memoryStorage } from "./prisma/store";
import { flushTelemetry, rowsOf } from "./telemetry";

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
  const rows = rowsOf("install-1234", await s.prisma.session.findMany(), await s.prisma.sessionEvent.findMany(), 0);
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

it("flushes once a day, keeps the mark on failure, and sends nothing when opted out", async () => {
  await aTask("Gym");
  const store = kv(), bodies: unknown[][] = [];
  const ok = (async (_: string, init: RequestInit) => { bodies.push(JSON.parse(String(init.body))); return new Response("{}"); }) as typeof fetch;
  const down = (async () => new Response("", { status: 503 })) as typeof fetch;
  const now = Date.now() + 1000;
  expect(await flushTelemetry(s, store, "https://sink.test", now, down)).toBe(0);
  expect(store.m.get("stats.sentUntil")).toBeUndefined();
  expect(await flushTelemetry(s, store, "https://sink.test", now, ok)).toBeGreaterThan(0);
  expect(await flushTelemetry(s, store, "https://sink.test", now + 3600_000, ok)).toBe(0); // same day
  store.m.set("stats.optOut", "1");
  expect(await flushTelemetry(s, store, "https://sink.test", now + 2 * 86400_000, ok)).toBe(0);
  expect(bodies).toHaveLength(1);
});
