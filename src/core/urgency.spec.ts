import { describe, expect, it } from "vitest";
import { urgency } from "./urgency";

const now = new Date("2026-11-08T12:00:00Z");
const at = (hours: number) => new Date(now.getTime() + hours * 3.6e6).toISOString();
const base = { start: at(-100), deadline: null, done: false };

describe("urgency", () => {
  it.each([
    [0, "hot"],
    [6, "hot"],
    [6.01, "soon"],
    [24, "soon"],
    [24.01, "none"],
    [-0.01, "none"],
  ])("task due in %s h is %s", (hours, level) => {
    expect(urgency({ ...base, type: "TASK", deadline: at(hours) }, now)).toBe(level);
  });

  it("uses the deadline for assignments", () => {
    expect(urgency({ ...base, type: "ASSIGNMENT", deadline: at(5) }, now)).toBe("hot");
    expect(urgency({ ...base, type: "ASSIGNMENT", start: at(5), deadline: at(100) }, now)).toBe("none");
  });

  it.each([
    [6, "hot"],
    [6.01, "soon"],
    [48, "soon"],
    [48.01, "none"],
    [-0.01, "none"],
  ])("exam starting in %s h is %s", (hours, level) => {
    expect(urgency({ ...base, type: "EXAM", start: at(hours) }, now)).toBe(level);
  });

  it("is none when done", () => {
    expect(urgency({ ...base, type: "TASK", deadline: at(1), done: true }, now)).toBe("none");
    expect(urgency({ ...base, type: "EXAM", start: at(1), done: true }, now)).toBe("none");
  });

  it("is none for other types and missing deadlines", () => {
    expect(urgency({ ...base, type: "LECTURE", start: at(1) }, now)).toBe("none");
    expect(urgency({ ...base, type: "DND", start: at(1) }, now)).toBe("none");
    expect(urgency({ ...base, type: "TASK", deadline: null }, now)).toBe("none");
  });
});
