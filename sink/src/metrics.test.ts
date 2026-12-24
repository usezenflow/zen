import { describe, expect, it, vi } from "vitest";
import worker from "./index";
import { asleep, installMetrics, metrics, validateEv, validateEvs, type Ev } from "./metrics";
import { page } from "./page";

const H = 3600, NOW = 1_800_000_000;
const VN9 = NOW - 10 * 86400 - ((NOW + 7 * H) % 86400) + 9 * H; // 09:00 Vietnam, ten days back
const U = "3f2a9c10-1b2c-4d3e-8f4a-5b6c7d8e9f01";
const ev = (o: Partial<Ev>): Ev => ({ v: 1, policy: "v9", install: U, sid: U, e: "kept", at: VN9, type: "TASK", src: "USER", kind: "STUDY", arrival: VN9 - 48 * H, dur: 60, ...o });

describe("installMetrics", () => {
  it("kept is one minus touches over suggestions", () => {
    const m = installMetrics([ev({ e: "kept", sid: "a-000001" }), ev({ e: "kept", sid: "b-000001" }), ev({ e: "kept", sid: "c-000001" }), ev({ e: "moved", sid: "d-000001" })], NOW);
    expect(m.kept_pct).toBe(75);
    expect(m.suggestions).toBe(4);
  });

  it("late, urgent, night, last day and pace come from each session's last placement", () => {
    const rows = [
      // due in 48 h of arriving (urgent), placed 1 h after its deadline: late
      ev({ sid: "late-0001", e: "kept", start: VN9, deadline: VN9 - H, arrival: VN9 - 47 * H }),
      // 5 days of room, ends 2 h before the deadline: last day, and starts 95% of the way in
      ev({ sid: "cram-0001", e: "kept", arrival: VN9 - 4 * 86400 - 21 * H + 60 * 60, start: VN9, deadline: VN9 + 3 * H }),
      // moved by the user to 02:00: night; its earlier placement no longer counts
      ev({ sid: "nite-0001", e: "kept", start: VN9, deadline: VN9 + 72 * H, arrival: VN9 - 24 * H }),
      ev({ sid: "nite-0001", e: "moved", at: VN9 + 1, start: VN9 - 7 * H, oldStart: VN9, deadline: VN9 + 72 * H, arrival: VN9 - 24 * H }),
      // deleted: gone from the schedule
      ev({ sid: "gone-0001", e: "kept", start: VN9, deadline: VN9 - 5 * H }),
      ev({ sid: "gone-0001", e: "deleted", at: VN9 + 2, start: VN9 }),
      ev({ sid: "cram-0001", e: "done", at: VN9 + 2 * H, start: VN9, deadline: VN9 + 3 * H, arrival: VN9 - 4 * 86400 - 20 * H }),
    ];
    const m = installMetrics(rows, NOW);
    expect(m.late_pct).toBeCloseTo(100 / 3);
    expect(m.urgent_late_pct).toBe(100); // only late-0001 had under 72 h of room (nite-0001 had 96)
    expect(m.night_pct).toBeCloseTo(100 / 3);
    expect(m.last_day_pct).toBe(50); // cram-0001 ends in its last day; nite-0001 (96 h of room) does not
    expect(m.completion_pct).toBeCloseTo(100 / 3);
    expect(m.pace_pct).toBeGreaterThan(0);
  });

  it("a second drag judges the student's own time, until the steward places it again", () => {
    const rows = [ev({ e: "kept", sid: "a" }), ev({ e: "moved", sid: "b" }), ev({ e: "moved", sid: "b", at: VN9 + 60 })];
    expect(installMetrics(rows, NOW).kept_pct).toBe(50); // one kept, one moved
    expect(metrics(rows, NOW).trend.map((t) => t.kept_pct).filter((v) => !Number.isNaN(v))).toEqual([50]);
    const again = [...rows, ev({ e: "system_move", sid: "b", at: VN9 + 120, start: VN9 }), ev({ e: "moved", sid: "b", at: VN9 + 180 })];
    expect(installMetrics(again, NOW).kept_pct).toBeCloseTo(100 / 3);
  });

  it("a sitting the steward removed is no longer placed", () => {
    const at = { start: VN9, deadline: VN9 + 5 * H };
    const m = installMetrics([ev({ e: "created", sid: "a", ...at }), ev({ e: "done", sid: "a", ...at, at: VN9 + H }), ev({ e: "created", sid: "b", ...at }), ev({ e: "system_move", sid: "b", at: VN9 + 1, oldStart: VN9, deadline: at.deadline })], NOW);
    expect(m.completion_pct).toBe(100); // only a is left, and it was done
  });

  it("a longer edit moves the end", () => {
    const m = installMetrics([ev({ start: VN9, deadline: VN9 + 90 * 60 }), ev({ e: "edited", at: VN9 + 1, dur: 120, deadline: VN9 + 90 * 60 })], NOW);
    expect(m.late_pct).toBe(100); // 60 min fitted the 90, 120 do not
  });

  it("a placement still ahead is not judged yet", () => {
    expect(Number.isNaN(installMetrics([ev({ start: NOW + H, deadline: NOW + 2 * H })], NOW).late_pct)).toBe(true);
  });

  it("moves per event counts the steward's moves over the user's actions", () => {
    const m = installMetrics([ev({ e: "created" }), ev({ e: "created", sid: "s2-00001" }), ev({ e: "system_move", plan: "plan-0001", reason: "moved" }), ev({ e: "system_move", plan: "plan-0001", reason: "split" })], NOW);
    expect(m.moves_per_event).toBe(0.5);
  });
});

it("a night hour is outside 07:00 to 23:00 Vietnam time", () => {
  expect(asleep(VN9, 60)).toBe(false);
  expect(asleep(VN9 + 13 * H + 1800, 60)).toBe(true); // 22:30 to 23:30
  expect(asleep(VN9 - 3 * H, 60)).toBe(true); // 06:00
});

it("averages each measure over installs", () => {
  const rows = [ev({ e: "kept" }), ev({ e: "moved", install: "install-bbbb" }), ev({ e: "created" })];
  const m = metrics(rows, NOW);
  expect(m.installs).toBe(2);
  expect(m.summary.kept_pct.mean).toBe(50); // 100 and 0
  expect(m.created).toBe(1);
  expect(m.events).toMatchObject({ created: 1, kept: 1, moved: 1, done: 0 });
});

describe("a time range", () => {
  const D = 86400, midnight = NOW - ((NOW + 7 * H) % D);
  it("counts from Vietnam midnight, and compares with the same span before", () => {
    const rows = [
      ev({ e: "kept", sid: "a", at: midnight - 6 * D }), // first second of the 7 days
      ev({ e: "moved", sid: "b", at: midnight - 13 * D }), // first second of the 7 days before
      ev({ e: "created", sid: "c", at: NOW }),
      ev({ e: "created", sid: "d", at: NOW - 7 * D + 1 }), // a week ago, but later in the day than now: in neither
    ];
    const m = metrics(rows, NOW, "v9", 7);
    expect(m.summary.kept_pct.mean).toBe(100);
    expect(m.created).toBe(1);
    expect(m.previous).toMatchObject({ kept_pct: 0, created: 0, active: 1 });
    expect(m.trend).toHaveLength(7);
    expect(m.trend[0].kept_pct).toBe(100);
    expect(m.trend[6].created).toBe(1);
    expect(m.trend[3].kept_pct).toBeNaN();
  });
  it("counts a placement when its planned time ends, even if it was planned before the range", () => {
    const rows = [ev({ e: "kept", at: midnight - 20 * D, arrival: midnight - 21 * D, start: midnight - D, deadline: midnight - 2 * D })];
    expect(metrics(rows, NOW, "v9", 7).summary.late_pct).toMatchObject({ mean: 100, n: 1 });
  });
  it("a second drag stays the student's own time when the first is before the range", () => {
    const rows = [ev({ e: "moved", at: midnight - 10 * D }), ev({ e: "moved", at: midnight - D })];
    expect(metrics(rows, NOW, "v9", 7).summary.kept_pct.n).toBe(0);
  });
  it("sends null, not a number, when the span before has no data", () => {
    const m = JSON.parse(JSON.stringify(metrics([ev({ at: NOW })], NOW, "v9", 7)));
    expect(m.summary.kept_pct.mean).toBe(100);
    expect(m.previous.kept_pct).toBeNull();
  });
  it("caches one answer per range, and any other query is all time", async () => {
    const put = vi.fn();
    vi.stubGlobal("caches", { default: { match: async () => undefined, put } });
    const env = { DB: { prepare: () => ({ all: async () => ({ results: [] }) }) } } as unknown as Parameters<typeof worker.fetch>[1];
    const lengths = [];
    for (const q of ["?days=7", "?days=7&x=1", "?days=999", ""])
      lengths.push(((await (await worker.fetch(new Request(`https://sink.test/metrics${q}`), env)).json()) as { trend: unknown[] }).trend.length);
    vi.unstubAllGlobals();
    expect(lengths).toEqual([7, 7, 12, 12]);
    expect(put.mock.calls.map(([k]) => new URL(k.url).search)).toEqual(["?days=7", "?days=7", "?days=all", "?days=all"]);
  });
  it("draws 12 weeks and all time in weeks, and a wrong clock cannot stretch all time", () => {
    expect(metrics([], NOW, "v9", 84).trend).toHaveLength(12);
    const m = metrics([ev({ at: 1_000_000_001 })], NOW, "v9");
    expect([m.trend.length, m.step, m.previous]).toEqual([104, 7, null]);
  });
});

it("the page shows no planner or statistics jargon", () => {
  expect(page()).not.toMatch(/\bv9\b|steward|linucb|zenflow|confidence|\bCI\b|\binstalls?'|\.ci\b/i);
});

it("the page's inline script parses", () => {
  expect(() => new Function(page().match(/<script>([\s\S]*)<\/script>/)![1])).not.toThrow();
});

describe("validation", () => {
  it("takes a well-formed row", () => expect(validateEv(ev({ deadline: VN9, start: VN9 }))).not.toBeNull());
  it("refuses any text: an unknown key, a free string in an enum, a title", () => {
    expect(validateEv({ ...ev({}), title: "Đọc sách" })).toBeNull();
    expect(validateEv(ev({ kind: "đọc sách" }))).toBeNull();
    expect(validateEv(ev({ sid: "has spaces in it" }))).toBeNull();
    for (const id of ["NguyenVanAnh", "sv-2212345", "lms-assignment-4821"]) {
      expect(validateEv(ev({ sid: id }))).toBeNull();
      expect(validateEv(ev({ install: id }))).toBeNull();
      expect(validateEv(ev({ plan: id }))).toBeNull();
    }
    expect(validateEv(ev({ reason: "because" }))).toBeNull();
    expect(validateEv(ev({ type: "LECTURE" }))).toBeNull();
  });
  it("refuses an empty or oversized batch", () => {
    expect(validateEvs([]).ok).toBe(false);
    expect(validateEvs(Array.from({ length: 501 }, () => ev({}))).ok).toBe(false);
  });
});
