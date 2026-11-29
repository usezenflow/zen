import { beforeEach, describe, expect, it, vi } from "vitest";
import { newModel, plan } from "../planner";
import type { Task, TaskEvent } from "./types";
import { firstFree, markRolled, resume, stopLater, swipeLater } from "./apply";
import { plain, t } from "./i18n";

const db = vi.hoisted(() => ({ tasks: new Map<string, any>(), events: new Map<string, any>(), kv: new Map<string, string>(), model: null as any }));
vi.mock("./store", () => ({
  allTasks: async () => [...db.tasks.values()],
  putTasks: async (ts: Task[]) => ts.forEach((x) => db.tasks.set(x.id, x)),
  removeTasks: async (ids: string[]) => ids.forEach((i) => db.tasks.delete(i)),
  allEvents: async () => [...db.events.values()],
  putEvent: async (e: TaskEvent) => void db.events.set(e.id, e),
  putEvents: async (es: TaskEvent[]) => es.forEach((e) => db.events.set(e.id, e)),
  removeEvents: async (ids: string[]) => ids.forEach((i) => db.events.delete(i)),
  keptPlaced: async () => ({ kept: new Set(), placed: new Map() }),
  loadModel: async (now: number) => db.model ?? newModel(now),
  saveModel: async (m: unknown) => void (db.model = m),
  kvGet: async (k: string) => db.kv.get(k) ?? null,
  kvSet: async (k: string, v: string) => void db.kv.set(k, v),
}));
// sync.ts pulls in the campus, queue and device modules: none of them is touched by the clock's replans.
vi.mock("expo-secure-store", () => ({}));
vi.mock("expo/fetch", () => ({ fetch: (u: string, i?: RequestInit) => globalThis.fetch(u, i) }));
vi.mock("react-native", () => ({ AppState: { currentState: "background" }, Platform: { OS: "ios" } }));
vi.mock("expo-notifications", () => ({ scheduleNotificationAsync: vi.fn(async () => undefined) }));
vi.mock("./queue", () => ({ enqueue: async () => {}, dropWhere: async () => {}, work: async () => {}, nextDue: async () => null, snapshot: async () => ({ jobs: [], current: null }), onQueue: () => () => {} }));
vi.mock("./dlu", () => ({ loadCreds: async () => null, hasPortal: () => false, hasLms: () => false, materialize: () => ({ upserts: [], deletes: [], digest: { exams: [], assignments: [], rooms: [], moved: [], due: [], makeup: [], cancelled: [] } }) }));
vi.mock("./dlu/background", () => ({ stopBackgroundSync: async () => undefined }));
vi.mock("./widgets", () => ({ pushWidgetsNow: async () => undefined }));

const H = 3600_000, MIN = 60_000;
const at = (h: number, m = 0, d = 0) => new Date(2026, 10, 16 + d, h, m).getTime(); // a Monday
const NOW = at(8);
const task = (id: string, o: Partial<Task> = {}): Task => ({ id, title: id, kind: "study", source: "user", effort: 60, createdAt: NOW, ...o } as Task);

beforeEach(() => { db.tasks.clear(); db.events.clear(); db.kv.clear(); db.model = null; });

describe("the clock: a block is busy through its grace, then missed", () => {
  const block = () => task("h", { start: at(9), end: at(10) });
  it("inside the 15 min grace the block is still busy: nothing is rolled yet", () => {
    const { diff } = plan([block()], [], newModel(at(10, 10)), at(10, 10));
    expect(diff.placed.some((p) => p.id === "h")).toBe(false);
  });
  it("past the grace it is missed and rolls forward from its old start", () => {
    const { diff } = plan([block()], [], newModel(at(10, 20)), at(10, 20));
    const p = diff.placed.find((x) => x.id === "h");
    expect(p?.start).toBeGreaterThanOrEqual(at(10, 20));
    expect(p?.from).toBe(at(9));
  });
});

describe("a time set by hand is a hold, not a pin", () => {
  const held = () => task("h", { start: at(15), end: at(16), userEdited: ["start"], holdUntil: at(12) });
  it("busy while the hold runs: no piece is planned over it", () => {
    const { diff } = plan([held(), task("a")], [], newModel(at(8)), at(8));
    expect(diff.placed.some((p) => p.id === "h")).toBe(false);
  });
  it("after the hold ends it is a preference the planner may place again", () => {
    const { diff } = plan([held()], [], newModel(at(13)), at(13));
    expect(diff.placed.find((p) => p.id === "h")?.start).toBe(at(15));
  });
});

describe("a pull takes any of the freed gaps", () => {
  it("a task moves into the second gap when the first is too small", () => {
    const C = task("c", { start: at(14), end: at(15) });
    const gaps = [{ from: at(9), to: at(9, 30) }, { from: at(11), to: at(12) }];
    const { diff } = plan([C], [], newModel(at(8)), at(8), { pull: gaps });
    expect(diff.placed.find((p) => p.id === "c")?.start).toBe(at(11));
  });
});

describe("a said block that is set aside does not fire later actions", () => {
  it("swipeLater on a fixed lecture writes nothing and logs no event", async () => {
    db.tasks.set("L", task("L", { fixed: "lecture", source: "dlu", start: at(13), end: at(14), effort: 60 }));
    await swipeLater("L", NOW);
    expect([...db.events.values()].filter((e) => e.type === "later")).toHaveLength(0);
    expect(db.tasks.get("L").start).toBe(at(13));
  });
  it("swipeLater on an overdue block with an empty afternoon moves it, never 'no better slot'", async () => {
    db.tasks.set("r", task("r", { title: "Báo cáo", start: at(11), end: at(14), effort: 180 }));
    const r = await swipeLater("r", at(14, 48));
    const starts = [...db.tasks.values()].filter((x) => x.id === "r" || x.parentId === "r").flatMap((x) => (x.start === undefined ? [] : [x.start]));
    expect(starts.length).toBeGreaterThan(0);
    expect(Math.min(...starts)).toBeGreaterThanOrEqual(at(14, 48));
    expect(plain(r.toast)).toMatch(/^Đã dời Báo cáo sang /); // named, never the "no better slot" line
  });
});

describe("Dừng on a block under way", () => {
  it("keeps the minutes worked, shrinks to what is left and books it later; Hoàn tác puts it all back", async () => {
    db.tasks.set("w", task("w", { start: at(9), end: at(10), effort: 60 }));
    const r = await stopLater("w", at(9, 20));
    const x = db.tasks.get("w");
    expect(x.workedMin).toBe(20);
    expect(x.effort).toBe(40);
    expect(x.start).toBeGreaterThanOrEqual(at(9, 20));
    expect(r.toast).toMatch(/^Dời phần còn lại sang /);
    await r.undo();
    expect(db.tasks.get("w")).toMatchObject({ start: at(9), effort: 60 });
    expect(db.tasks.get("w").workedMin ?? 0).toBe(0);
  });
  it("a fixed block is not stopped", async () => {
    db.tasks.set("L", task("L", { fixed: "lecture", source: "dlu", start: at(9), end: at(10) }));
    await stopLater("L", at(9, 20));
    expect(db.tasks.get("L")).toMatchObject({ start: at(9), effort: 60 });
  });
});

describe("markRolled: the five-misses question is marked once", () => {
  it("the first call marks it and says so; later calls do not", async () => {
    db.tasks.set("r", task("r", { misses: 5 }));
    expect(await markRolled("r")).toBe(true);
    expect(db.tasks.get("r").askedRolled).toBe(true);
    expect(await markRolled("r")).toBe(false);
  });
  it("an unknown task is not marked", async () => {
    expect(await markRolled("nope")).toBe(false);
  });
});

describe("Bắt đầu on an overdue block", () => {
  const setup = () => {
    db.tasks.set("r", task("r", { title: "Báo cáo", start: at(11, 4), end: at(14, 4), effort: 180 }));
    db.tasks.set("b", task("b", { title: "Code B-tree", start: at(14, 30), end: at(16, 30), effort: 120 }));
  };
  it("books the whole block in the first free gap after what runs now, never on top of it, never unscheduled", async () => {
    setup();
    db.tasks.set("o", task("o", { title: "Outline", start: at(20, 30), end: at(21, 15), effort: 45 }));
    await resume("r", at(15, 4));
    expect([db.tasks.get("r").start, db.tasks.get("r").end]).toEqual([at(16, 30), at(19, 30)]);
    expect([db.tasks.get("b").start, db.tasks.get("o").start]).toEqual([at(14, 30), at(20, 30)]); // nothing else moved
  });
  it("skips a gap too short for it", async () => {
    setup();
    db.tasks.set("o", task("o", { title: "Outline", start: at(18), end: at(18, 30), effort: 30 }));
    await resume("r", at(15, 4));
    expect(db.tasks.get("r").start).toBe(at(18, 30));
  });
  it("no room left today: the planner books it, it keeps a time and the toast names it", async () => {
    setup();
    const r = await resume("r", at(20));
    const starts = [...db.tasks.values()].filter((y) => y.id === "r" || y.parentId === "r").flatMap((y) => (y.start === undefined ? [] : [y.start]));
    expect(Math.min(...starts)).toBeGreaterThan(at(20));
    expect(plain(r.toast)).toMatch(/^Đã dời Báo cáo sang /);
  });
  it("firstFree: from a free moment it is now, on the 5-minute grid", () => {
    expect(firstFree([task("a", { start: at(9), end: at(10) })], "x", at(10, 2), 30 * MIN)).toBe(at(10, 5));
    expect(firstFree([], "x", at(21, 40), 30 * MIN)).toBeUndefined(); // past 22:00
  });
});

describe("a hand-set time over a block under way", () => {
  it("cuts the running block to end where the new one starts; it never loses its time", async () => {
    const { apply } = await import("./apply");
    db.tasks.set("b", task("b", { title: "Code B-tree", start: at(14, 30), end: at(16, 30), effort: 120 }));
    db.tasks.set("m", task("m", { title: "Mine", start: at(20), end: at(21), effort: 60 }));
    await apply([{ op: "edit", target: "m", when: new Date(at(15, 30)).toISOString() }], at(15));
    expect([db.tasks.get("b").start, db.tasks.get("b").end]).toEqual([at(14, 30), at(15, 30)]);
    expect(db.tasks.get("m").start).toBe(at(15, 30));
  });
});

describe("a repeat dropped on a day that already has it", () => {
  const occ = (id: string, d: number, h: number, m = 0) => task(id, { title: "Gym", kind: "exercise" as Task["kind"], rrule: "FREQ=DAILY", seriesId: "s1", start: at(h, m, d), end: at(h, m, d) + 60 * MIN, effort: 60 });
  it("close in time: merges into the twin, padded by the sitting buffer (never doubled), one undo", async () => {
    const { moveToDay } = await import("./apply");
    db.tasks.set("a", occ("a", 1, 7)); db.tasks.set("b", occ("b", 2, 8));
    const r = await moveToDay("a", at(0, 0, 2), at(6));
    expect(db.tasks.get("a").deletedAt).toBeDefined();
    const b = db.tasks.get("b");
    expect(b.start).toBe(at(8, 0, 2));
    expect(b.effort).toBe(90); // 60 padded: +30 at most, not 120
    expect(b.end).toBe(at(9, 30, 2));
    expect(plain(r.toast)).toMatch(/^Đã gộp vào buổi Gym/);
    await r.undo();
    expect(db.tasks.get("a").deletedAt).toBeUndefined();
    expect(db.tasks.get("b").effort).toBe(60);
  });
  it("far apart in time (other part of the day, 2 h+): no merge, it just moves", async () => {
    const { mergeTwin } = await import("./apply");
    const all = [occ("a", 1, 7), occ("b", 2, 19)];
    expect(mergeTwin(all, "a", at(0, 0, 2))).toBeUndefined();
    expect(mergeTwin([occ("a", 1, 7), occ("b", 2, 10, 30)], "a", at(0, 0, 2))?.id).toBe("b"); // same part (sáng)
    expect(mergeTwin([occ("a", 1, 7), task("c", { title: "Gym", start: at(7, 0, 2), end: at(8, 0, 2) })], "a", at(0, 0, 2))).toBeUndefined(); // not the same series
  });
});

describe("put off: the first free slot 2 h on (DEFER_GAP), never 15 minutes later", () => {
  it("Dừng books what is left 2 h on, today, in a free slot", async () => {
    db.tasks.set("w", task("w", { start: at(9), end: at(11), effort: 120 }));
    db.tasks.set("x", task("x", { title: "Busy", start: at(11, 30), end: at(12, 30), effort: 60 }));
    await stopLater("w", at(9, 30));
    const w = db.tasks.get("w");
    expect([w.start, w.end]).toEqual([at(12, 30), at(14)]); // 11:30 is the floor, taken: right after it; 90 min left
    expect(db.tasks.get("x").start).toBe(at(11, 30)); // nothing else moved
  });
  it("later on a block not begun: the first free slot 2 h on, today", async () => {
    db.tasks.set("a", task("a", { start: at(15), end: at(16), effort: 60 }));
    await swipeLater("a", at(14, 50));
    expect(db.tasks.get("a").start).toBe(at(16, 50));
  });
  it("too late for today (past 22:00 with the gap): the planner books another day, never before the floor", async () => {
    db.tasks.set("a", task("a", { start: at(20), end: at(21), effort: 60 }));
    await swipeLater("a", at(20, 30));
    expect(db.tasks.get("a").start).toBeGreaterThanOrEqual(at(7, 0, 1));
  });
  it("a slot past its due is no slot: the planner decides", async () => {
    db.tasks.set("a", task("a", { start: at(15), end: at(16), effort: 60, deadline: at(17) }));
    await swipeLater("a", at(14, 50));
    expect(db.tasks.get("a").start).not.toBe(at(16, 50)); // 16:50–17:50 would end past the 17:00 due
    expect(db.tasks.get("a").notBefore).toBe(at(16, 50)); // and the planner may not go sooner than the floor
  });
});
