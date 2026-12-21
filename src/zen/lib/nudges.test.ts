import { expect, it, vi } from "vitest";
import { nudgesOf, overdue } from "./nudges";
import type { Task } from "./types";
vi.mock("expo-notifications", () => ({}));
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("./store", () => ({}));

const now = Date.UTC(2026, 10, 13, 2); // 09:00 in Vietnam
const h = 3600_000;
const task = (id: string, start: number | undefined, more: Partial<Task> = {}): Task => ({ id, title: id, kind: "study", source: "user", effort: 30, start, end: start === undefined ? undefined : start + h, createdAt: 0, ...more });

it("a passive Zen-placed block gets no start and no overrun nudge", () => {
  expect(nudgesOf([task("a", now + h), task("b", now - h / 2)], now)).toEqual([]);
});

it("a placed block, even one the user timed, gets no start nudge", () => {
  expect(nudgesOf([task("a", now + 5 * 60_000, { pinned: true }), task("b", now + 2 * h, { userEdited: ["start"] })], now)).toEqual([]);
});

it("blocks that ended unticked get one end-of-day nudge naming the count, not one each", () => {
  const eve = new Date(now).setHours(21, 0, 0, 0);
  const r = nudgesOf([task("x", now - 3 * h, { deadline: now - h }), task("y", now - 4 * h, { deadline: now - h })], now - 0).filter((n) => n.kind === "over");
  expect(r.map((n) => [n.id, n.n, n.at])).toEqual([["day", 2, eve]]);
});

it("done, deleted, fixed and untimed tasks get no nudge", () => {
  const r = nudgesOf([
    task("done", now + h, { doneAt: now }),
    task("gone", now + h, { deletedAt: now }),
    task("class", now + h, { fixed: "lecture" }),
    task("untimed", undefined),
  ], now);
  expect(r.filter((n) => n.id !== "day")).toEqual([]); // only the end-of-day nudge may exist
});

it("overdue: today's due plans past the 15 min grace, earliest first; classes, exams and flexible blocks are no miss", () => {
  const r = overdue([
    task("due", now - 2 * h, { deadline: now - h }),
    task("flex", now - 2 * h), // placed by Zen, no due: its clock passing is no miss
    task("grace", now - h - 5 * 60_000, { deadline: now }),
    task("done", now - 2 * h, { doneAt: now, deadline: now - h }),
    task("class", now - 3 * h, { fixed: "lecture" }),
    task("exam", now - 3 * h, { fixed: "exam", deadline: now - 2 * h }), // an exam carries a deadline too, but only plans are ticked
    task("yday", now - 30 * h, { deadline: now - 29 * h }),
  ], now);
  expect(r.map((x) => x.id)).toEqual(["due"]);
});
