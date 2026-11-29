import { beforeEach, describe, expect, it, vi } from "vitest";
import { newModel, plan } from "../planner";
import type { Task, TaskEvent } from "./types";
import { markRolled, stopLater, swipeLater } from "./apply";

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
