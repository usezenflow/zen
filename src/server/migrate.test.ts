import { beforeEach, expect, it, vi } from "vitest";

vi.mock("@/zen/lib/store", () => import("../../test/mocks/store"));

import type { Task } from "@/zen/lib/types";
import { kvGet, kvSet, reset, seed } from "../../test/mocks/store";
import { Server } from "./index";
import { migrateZen, sessionOf } from "./migrate";
import { memoryStorage } from "./prisma/store";

const NOW = Date.UTC(2026, 11, 21, 3); // 10:00 in Vietnam
const H = 3600_000;
const task = (o: Partial<Task>): Task => ({ id: "t", title: "Đọc sách", kind: "study", source: "user", effort: 60, createdAt: NOW - H, ...o });

beforeEach(() => reset());

it("carries the student's own open work and leaves the rest", () => {
  expect(sessionOf(task({ deadline: NOW + 48 * H }), [], NOW)).toMatchObject({ type: "TASK", title: "Đọc sách", durationMinutes: 60, deadline: new Date(NOW + 48 * H).toISOString() });
  expect(sessionOf(task({ deadline: NOW + 48 * H, effortGuessed: true }), [], NOW)).toMatchObject({ durationGuessed: true });
  expect(sessionOf(task({ doneAt: NOW - H }), [], NOW)).toBeNull();
  expect(sessionOf(task({ deletedAt: NOW - H }), [], NOW)).toBeNull();
  expect(sessionOf(task({ source: "dlu" }), [], NOW)).toBeNull(); // the sync brings these back
  expect(sessionOf(task({ forId: "dlu:x" }), [], NOW)).toBeNull(); // prep is made again for synced exams
  expect(sessionOf(task({ parentId: "p" }), [], NOW)).toBeNull(); // a sitting goes with its parent
  expect(sessionOf(task({ fixed: "lecture", start: NOW + H, end: NOW + 2 * H }), [], NOW)).toBeNull();
});

it("keeps a whole task's time, plans a split one again, and keeps what is left of worked minutes", () => {
  const at = NOW + 5 * H;
  expect(sessionOf(task({ start: at, end: at + H }), [], NOW)?.scheduledStartTime).toBe(new Date(at).toISOString());
  expect(sessionOf(task({ start: at, end: at + H }), [task({ id: "k", parentId: "t" })], NOW)?.scheduledStartTime).toBeUndefined();
  expect(sessionOf(task({ effort: 120, workedMin: 45 }), [], NOW)?.durationMinutes).toBe(75);
  expect(sessionOf(task({ fixed: "busy", start: at, end: at + 2 * H }), [], NOW)).toMatchObject({ durationMinutes: 120, scheduledStartTime: new Date(at).toISOString() });
  expect(sessionOf(task({ fixed: "busy", start: NOW - 3 * H, end: NOW - 2 * H }), [], NOW)).toBeNull();
});

it("runs once, writes one session per open task and one per repeat", async () => {
  const s = await Server.open(memoryStorage());
  seed([
    task({ id: "a", deadline: NOW + 72 * H }),
    task({ id: "r1", title: "Gym", seriesId: "g", rrule: "FREQ=WEEKLY", start: NOW + 30 * H, end: NOW + 31 * H }),
    task({ id: "r2", title: "Gym", seriesId: "g", rrule: "FREQ=WEEKLY", start: NOW + 198 * H, end: NOW + 199 * H }),
    task({ id: "done", doneAt: NOW - H }),
  ]);
  await kvSet("sync.tt.try", String(NOW));
  expect(await migrateZen(s, NOW)).toBe(2);
  expect(await kvGet("sync.tt.try")).toBe(""); // the timetable is asked again
  expect(await migrateZen(s, NOW)).toBe(0);
  const rows = await s.prisma.session.findMany({ where: { deleted: false, source: "USER" } });
  expect(rows.some((r) => r.title === "Đọc sách")).toBe(true);
  expect(rows.some((r) => r.title === "Gym")).toBe(true);
});

it("imports nothing twice after a run killed before its marker, and one bad row does not stop the rest", async () => {
  const s = await Server.open(memoryStorage());
  seed([
    task({ id: "bad", deadline: NaN }),
    task({ id: "a", deadline: NOW + 72 * H }),
    task({ id: "b", deadline: NOW + 96 * H }), // same title, its own task
    task({ id: "long", title: "Tiểu luận", effort: 600, deadline: NOW + 200 * H }),
    task({ id: "r1", title: "Gym", fixed: "busy", seriesId: "g", rrule: "FREQ=WEEKLY", start: NOW + 30 * H, end: NOW + 31 * H }),
  ]);
  expect(await migrateZen(s, NOW)).toBe(4);
  const count = await s.prisma.session.count();
  await kvSet("migrated.zenflow", ""); // as if killed between the flush and the marker
  expect(await migrateZen(s, NOW)).toBe(0);
  expect(await s.prisma.session.count()).toBe(count);
});
