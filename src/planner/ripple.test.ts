import { describe, expect, it } from "vitest";
import type { Task } from "../lib/types";
import { newModel, plan } from "./index";
import { DAY, dayStart } from "./features";
import { RIPPLE } from "./place";

const now = new Date(2026, 10, 16, 8, 0).getTime(); // Monday 08:00
const task = (id: string, o: Partial<Task> = {}): Task => ({ id, title: id, kind: "study", source: "user", effort: 60, createdAt: now, ...o });
const day = (d: number) => dayStart(now) + d * DAY;

describe("ripple window and audit", () => {
  const due = { deadline: day(1) + 23 * 3600_000 }; // due tomorrow night: day 1 is where it belongs

  it("a window that holds the slot passes the audit, and the piece stays inside it", () => {
    const { diff } = plan([task("a", due)], [], newModel(now), now, { window: { from: day(0), to: day(2) }, audit: true });
    const pl = diff.placed.find((p) => p.id === "a")!;
    expect(pl.start).toBeGreaterThanOrEqual(day(0));
    expect(pl.start).toBeLessThan(day(2));
    expect(diff.audit!.unplaced).toBe(0);
    expect(diff.audit!.worst).toBeLessThanOrEqual(RIPPLE.regret);
  });

  it("a window too far from the due fails the audit, so the ladder would widen it", () => {
    const { diff } = plan([task("a", due)], [], newModel(now), now, { window: { from: day(5), to: day(6) }, audit: true, must: ["a"] });
    const a = diff.audit!;
    expect(a.unplaced > 0 || a.worst > RIPPLE.regret).toBe(true);
    // a waiting task the change is not about may keep waiting: it is not this ripple's failure
    expect(plan([task("a", due)], [], newModel(now), now, { window: { from: day(5), to: day(6) }, audit: true }).diff.audit!.unplaced).toBe(0);
  });

  it("without a window nothing is audited", () => {
    expect(plan([task("a", due)], [], newModel(now), now, { audit: true }).diff.audit).toBeUndefined();
  });

  it("after a class lands, a windowed plan never overlaps the class or another task", () => {
    const busy = [{ start: day(0) + 7 * 3600_000, end: day(0) + 9 * 3600_000 }];
    const flex = Array.from({ length: 12 }, (_, i) => task(`f${i}`, { effort: 60, deadline: day(2 + (i % 4)) + 23 * 3600_000 }));
    const m = newModel(now);
    const first = plan(flex, busy, m, now).diff.placed;
    const prior = flex.map((x) => ({ ...x, start: first.find((p) => p.id === x.id)?.start, end: first.find((p) => p.id === x.id)?.end }));
    const cls = { start: day(1) + 8 * 3600_000, end: day(1) + 18 * 3600_000 };
    const hit = prior.filter((x) => x.start! < cls.end && cls.start < x.end!).map((x) => x.id);
    const near = prior.filter((x) => x.start! < cls.end + 90 * 60_000 && cls.start - 90 * 60_000 < x.end!).map((x) => x.id);
    const { diff } = plan(prior, [...busy, cls], m, now, { only: near, window: { from: day(1), to: day(2) }, audit: true, must: hit });
    const all = new Map(prior.map((x) => [x.id, { start: x.start!, end: x.end! }]));
    for (const p of diff.placed) all.set(p.id, { start: p.start, end: p.end });
    const iv = [...all.values()].sort((a, b) => a.start - b.start);
    for (let i = 0; i < iv.length; i++) {
      expect(iv[i].start < cls.end && cls.start < iv[i].end).toBe(false);
      if (i) expect(iv[i].start).toBeGreaterThanOrEqual(iv[i - 1].end);
    }
    expect(diff.audit!.unplaced).toBe(0);
  });
});
