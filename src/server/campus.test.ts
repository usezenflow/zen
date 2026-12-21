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
const fetched = vi.hoisted(() => ({ exams: [] as unknown[] }));
vi.mock("@/zen/lib/dlu/client", async (actual) => ({
  ...(await actual<typeof import("@/zen/lib/dlu/client")>()),
  fetchExams: async () => fetched.exams,
}));

import { saveCreds } from "@/zen/lib/dlu";
import { _reset as resetQueue } from "@/zen/lib/queue";
import { reset as resetKv } from "../../test/mocks/store";
import { drain, ask } from "./campus";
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
  const b = await s.prisma.session.findFirst({ where: { externalKey: "portal:exam:b" } });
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
