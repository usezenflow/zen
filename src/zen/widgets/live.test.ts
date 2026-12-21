import { expect, it } from "vitest";
import type { Task } from "../lib/types";
import { liveOf } from "./live";

const at = (h: number, m = 0) => new Date(2026, 10, 16, h, m).getTime();
const task = (id: string, s: number, e: number, x: Partial<Task> = {}): Task =>
  ({ id, title: id, kind: "self", source: "user", effort: (e - s) / 60000, start: s, end: e, createdAt: 0, ...x });

it("shows the planned block running now, and nothing else", () => {
  const tasks = [
    task("class", at(14), at(16), { fixed: "lecture" }),
    task("report", at(14, 30), at(15, 30)),
    task("done", at(14), at(15), { doneAt: at(14, 40) }),
  ];
  expect(liveOf(tasks, at(14, 45))).toEqual({
    title: "report", kind: "task", times: "14:30 – 15:30", start: at(14, 30), end: at(15, 30), url: "zen:///?open=report",
  });
  expect(liveOf(tasks, at(14, 15))).toBeNull(); // only the class runs
  expect(liveOf(tasks, at(15, 30))).toBeNull(); // the block has ended
});

it("tints prep sittings by what they prepare for", () => {
  expect(liveOf([task("p", at(9), at(10), { forId: "dlu:e1" })], at(9, 30))?.kind).toBe("study");
  expect(liveOf([task("p", at(9), at(10), { forId: "dlu:lms:a1" })], at(9, 30))?.kind).toBe("asg");
  expect(liveOf([task("p", at(9), at(10), { kind: "study" })], at(9, 30))?.kind).toBe("study");
});
