import { describe, expect, it } from "vitest";
import { asleep, installMetrics, metrics, validateEv, validateEvs, type Ev } from "./metrics";

const H = 3600, NOW = 1_800_000_000;
const VN9 = NOW - 10 * 86400 - ((NOW + 7 * H) % 86400) + 9 * H; // 09:00 Vietnam, ten days back
const ev = (o: Partial<Ev>): Ev => ({ v: 1, policy: "v9", install: "install-aaaa", sid: "sid-00000001", e: "kept", at: VN9, type: "TASK", src: "USER", kind: "STUDY", arrival: VN9 - 48 * H, dur: 60, ...o });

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
  expect(m.tasksCreated).toBe(1);
  expect(m.createdPerDay).toHaveLength(30);
});

describe("validation", () => {
  it("takes a well-formed row", () => expect(validateEv(ev({ deadline: VN9, start: VN9 }))).not.toBeNull());
  it("refuses any text: an unknown key, a free string in an enum, a title", () => {
    expect(validateEv({ ...ev({}), title: "Đọc sách" })).toBeNull();
    expect(validateEv(ev({ kind: "đọc sách" }))).toBeNull();
    expect(validateEv(ev({ sid: "has spaces in it" }))).toBeNull();
    expect(validateEv(ev({ reason: "because" }))).toBeNull();
    expect(validateEv(ev({ type: "LECTURE" }))).toBeNull();
  });
  it("refuses an empty or oversized batch", () => {
    expect(validateEvs([]).ok).toBe(false);
    expect(validateEvs(Array.from({ length: 501 }, () => ev({}))).ok).toBe(false);
  });
});
