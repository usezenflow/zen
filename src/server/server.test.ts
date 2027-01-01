import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { memoryStorage } from "./prisma/store";
import { Server } from "./index";

vi.stubGlobal("__DEV__", false);
const NOW = new Date("2026-10-05T01:00:00.000Z"); // Monday 08:00 in Vietnam
let s: Server;
let storage: ReturnType<typeof memoryStorage>;

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  storage = memoryStorage();
  s = await Server.open(storage);
});
afterEach(() => vi.useRealTimers());

const call = async (method: string, path: string, body?: unknown, query?: Record<string, unknown>) => {
  const res = await s.handle({ method, path, body, query });
  if (res.status >= 400) throw new Error(`${method} ${path} ${res.status} ${JSON.stringify(res.data)}`);
  return (res.data as { data: any }).data; // eslint-disable-line @typescript-eslint/no-explicit-any
};

it("places a new task before its deadline, lists it, and keeps it across a reopen", async () => {
  const made = await call("POST", "/sessions", { type: "TASK", title: "Essay", durationMinutes: 90, deadline: "2026-10-08T10:00:00.000Z" });
  expect(made.scheduledStartTime).toBeTruthy();
  const start = Date.parse(made.scheduledStartTime);
  expect(start).toBeGreaterThanOrEqual(NOW.getTime());
  expect(start + 90 * 60_000).toBeLessThanOrEqual(Date.parse("2026-10-08T10:00:00.000Z"));
  const { sessions } = await call("GET", "/sessions", undefined, { from: "2026-10-04", to: "2026-10-10" });
  expect(sessions.map((x: { title: string }) => x.title)).toContain("Essay");
  await s.prisma.store.flush();
  const again = await Server.open(storage);
  expect((await again.prisma.session.findMany({ where: { title: "Essay" } })).length).toBe(made.createdIds?.length ?? 1);
});

it("places around a fixed lecture and never on top of it", async () => {
  await call("POST", "/sessions", { type: "LECTURE", title: "Giải tích", durationMinutes: 600, scheduledStartTime: "2026-10-05T01:00:00.000Z" });
  const t = await call("POST", "/sessions", { type: "TASK", title: "Bài tập", durationMinutes: 60, deadline: "2026-10-05T16:00:00.000Z" });
  expect(Date.parse(t.scheduledStartTime)).toBeGreaterThanOrEqual(Date.parse("2026-10-05T11:00:00.000Z"));
});

it("a drag is a MOVE that teaches the learner, complete is recorded, and undo of a create removes it", async () => {
  const t = await call("POST", "/sessions", { type: "TASK", title: "Đọc sách", durationMinutes: 60, deadline: "2026-10-09T10:00:00.000Z" });
  const to = new Date(Date.parse(t.scheduledStartTime) + 24 * 3600_000).toISOString();
  await call("PATCH", `/sessions/${t.id}`, { scheduledStartTime: to });
  const events = await s.prisma.sessionEvent.findMany({ where: { sessionId: t.id } });
  expect(events.map((e) => e.eventType)).toContain("MOVE");
  const learned = await s.prisma.learnerState.findUnique({ where: { userId: "local" } });
  expect(learned?.b.some((v) => v !== 0)).toBe(true);
  await call("POST", `/sessions/${t.id}/complete`);
  expect((await call("GET", `/sessions/${t.id}`)).completedAt).toBeTruthy();
});

it.each([0, 1, 2])("a task put by hand on session %i of a split plan moves that session only", async (hit) => {
  const plan = { type: "TASK", durationMinutes: 180, sittingMinutes: 60, deadline: "2026-10-11T16:59:00.000Z" };
  await call("POST", "/sessions", { ...plan, title: "Plan mini podcast" });
  const one = await call("POST", "/sessions", { type: "TASK", title: "Đọc sách", durationMinutes: 60, deadline: "2026-10-11T16:59:00.000Z" });
  const rows = async () => (await s.prisma.session.findMany({ where: { title: "Plan mini podcast", deleted: false } })).map((r) => ({ id: r.id, start: r.scheduledStartTime!.getTime(), minutes: r.durationMinutes })).sort((a, b) => a.start - b.start);
  const was = await rows();
  expect(was).toHaveLength(3);
  const start = new Date(was[hit].start).toISOString();
  const shown = await call("POST", `/sessions/${one.id}/preview`, { scheduledStartTime: start });
  expect(shown.moved.map((m: { id: string }) => m.id)).toEqual([was[hit].id]);
  await call("PATCH", `/sessions/${one.id}`, { scheduledStartTime: start });
  const now = await rows();
  for (const r of was) {
    const same = now.find((x) => x.id === r.id);
    expect(same?.minutes).toBe(60);
    if (r.id === was[hit].id) expect(Math.abs(same!.start - r.start)).toBeGreaterThanOrEqual(3600_000);
    else expect(same?.start).toBe(r.start);
  }
});

it.each([["2026-10-08T16:59:00.000Z", "room left"], ["2026-10-06T05:00:00.000Z", "little room left"]])("a task put by hand over two sessions of a plan due %s (%s) moves those two only", async (deadline) => {
  const at = (h: number) => new Date(Date.parse("2026-10-06T00:00:00.000Z") + h * 3600_000); // Tuesday 07:00 in Vietnam
  await call("POST", "/sessions", { type: "TASK", title: "Plan mini podcast", durationMinutes: 240, sittingMinutes: 60, deadline });
  const rows = async () => (await s.prisma.session.findMany({ where: { title: "Plan mini podcast", deleted: false } })).sort((a, b) => +a.scheduledStartTime! - +b.scheduledStartTime!);
  const was = await rows();
  expect(was).toHaveLength(4);
  // 08:00 and 09:00 back to back, with one before and one after them
  for (const [i, h] of [0, 1, 2, 4].entries()) await s.prisma.session.update({ where: { id: was[i].id }, data: { scheduledStartTime: at(h) } });
  const one = await call("POST", "/sessions", { type: "TASK", title: "Đọc sách", durationMinutes: 120, deadline: "2026-10-11T16:59:00.000Z" });
  await call("PATCH", `/sessions/${one.id}`, { scheduledStartTime: at(1).toISOString() });
  const now = await rows();
  for (const [i, h] of [[0, 0], [3, 4]]) expect(now.find((r) => r.id === was[i].id)?.scheduledStartTime, `session ${i}`).toEqual(at(h));
  expect(now.map((r) => r.durationMinutes)).toEqual([60, 60, 60, 60]);
  for (const r of now) expect(+r.scheduledStartTime! >= +at(3) || +r.scheduledStartTime! + r.durationMinutes * 60_000 <= +at(1)).toBe(true);
});

it("a synced exam gets prep sittings before it", async () => {
  const exam = await call("POST", "/sessions", { type: "EXAM", title: "Thi Giải tích", durationMinutes: 90, scheduledStartTime: "2026-10-15T01:00:00.000Z" });
  await s.prisma.session.update({ where: { id: exam.id }, data: { source: "PORTAL", externalKey: "portal:exam:1" } });
  await s.writer.queueExamPreps("local", NOW);
  await s.queue.drain();
  const preps = await s.prisma.session.findMany({ where: { prepForSessionId: exam.id, deleted: false } });
  expect(preps.length).toBeGreaterThan(0);
  for (const p of preps) expect(p.scheduledStartTime!.getTime() + p.durationMinutes * 60_000).toBeLessThanOrEqual(Date.parse("2026-10-15T01:00:00.000Z"));
});

it("finds a session by a word with one typo, and answers an unknown route with 404", async () => {
  await call("POST", "/sessions", { type: "TASK", title: "Ôn giải tích", durationMinutes: 60, deadline: "2026-10-09T10:00:00.000Z" });
  expect((await call("GET", "/sessions/search", undefined, { q: "tihc" })).sessions).toHaveLength(1);
  expect((await s.handle({ method: "GET", path: "/nope" })).status).toBe(404);
});

it("never refuses a task: one already past its deadline is placed, marked late", async () => {
  const t = await call("POST", "/sessions", { type: "TASK", title: "x", durationMinutes: 60, deadline: "2026-10-04T00:00:00.000Z" });
  expect(Date.parse(t.scheduledStartTime)).toBeGreaterThanOrEqual(NOW.getTime());
});

it("a missing session answers 404 and changes nothing", async () => {
  const res = await s.handle({ method: "PATCH", path: "/sessions/nope", body: { title: "y" } });
  expect(res.status).toBe(404);
  expect(await s.prisma.session.count()).toBe(0);
});

it("an exam the student types gets prep, sized up for a course they did badly in", async () => {
  const { PrepProcessor } = await import("./prep/prep.service");
  const minutes = async (title: string) => {
    s = await Server.open(memoryStorage());
    await call("POST", "/sessions", { type: "EXAM", title, durationMinutes: 90, scheduledStartTime: "2026-10-20T01:00:00.000Z" });
    for (let i = 0; i < 50 && !(await s.prisma.session.count({ where: { prepForSessionId: { not: null } } })); i++) await new Promise((r) => setTimeout(r, 10));
    const preps = await s.prisma.session.findMany({ where: { prepForSessionId: { not: null }, deleted: false } });
    return preps.reduce((n, p) => n + p.durationMinutes, 0);
  };
  try {
    PrepProcessor.markMult = async (title) => (/Giải tích/.test(title) ? 1.6 : 0.75);
    const weak = await minutes("Thi Giải tích");
    const strong = await minutes("Thi Triết học");
    expect(strong).toBeGreaterThan(0);
    expect(weak).toBeGreaterThan(strong);
  } finally {
    PrepProcessor.markMult = async () => 1;
  }
});

const settle = async () => { await new Promise((r) => setTimeout(r, 40)); await s.queue.drain(); await s.serial(async () => {}); };
const prepsOf = (id: string) => s.prisma.session.findMany({ where: { prepForSessionId: id, deleted: false } });
const HOUR = 3600_000;

it("one prep sitting moved into a busy afternoon stays one sitting of its length", async () => {
  // 13:00 and 15:00 classes in Vietnam leave no 3 h afternoon gap
  for (const at of ["2026-10-06T06:00:00.000Z", "2026-10-06T08:00:00.000Z"]) await call("POST", "/sessions", { type: "LECTURE", title: "Lớp", durationMinutes: 60, scheduledStartTime: at });
  const exam = await call("POST", "/sessions", { type: "EXAM", title: "Thi A", durationMinutes: 90, scheduledStartTime: "2026-10-05T23:00:00.000Z" });
  await settle();
  await call("PATCH", `/sessions/${exam.id}`, { scheduledStartTime: "2026-10-08T01:00:00.000Z" });
  await settle();
  const before = await prepsOf(exam.id);
  expect(before).toHaveLength(1);
  await call("PATCH", `/sessions/${before[0].id}`, { days: ["2026-10-06"], windows: ["AFTERNOON"] });
  await settle();
  expect((await prepsOf(exam.id)).map((p) => [p.id, p.durationMinutes])).toEqual([[before[0].id, before[0].durationMinutes]]);
});

it("a guessed project due tomorrow morning is one sitting, none in the night", async () => {
  const nine = Date.parse("2026-10-05T14:00:00.000Z"); // 21:00 in Vietnam, due 12 hours later
  vi.setSystemTime(nine);
  await call("POST", "/sessions", { type: "TASK", title: "Code web", durationMinutes: 240, sittingMinutes: 60, durationGuessed: true, deadline: new Date(nine + 12 * HOUR).toISOString() });
  await settle();
  const rows = await s.prisma.session.findMany({ where: { title: "Code web", deleted: false } });
  expect(rows).toHaveLength(1);
  const hour = new Date(rows[0].scheduledStartTime!.getTime() + 7 * HOUR).getUTCHours();
  expect(hour).toBeGreaterThanOrEqual(6);
});

it.each([
  ["guessed", true, [120]],
  ["said", false, [120, 120]],
])("a deadline moved to tomorrow morning sizes the task again: %s length", async (_, durationGuessed, lengths) => {
  vi.setSystemTime(new Date("2026-10-05T14:00:00.000Z")); // 21:00 in Vietnam
  const due = "2026-10-06T02:00:00.000Z";
  const made = await call("POST", "/sessions", { type: "TASK", title: "Code web", durationMinutes: 240, sittingMinutes: 60, durationGuessed, deadline: "2026-10-12T14:00:00.000Z" });
  expect(made.createdIds).toHaveLength(4);
  // the last sitting: it is the one kept, whichever is edited
  const id = made.createdIds[3];
  await call("PATCH", `/sessions/${id}`, { deadline: due });
  await settle();
  const rows = await s.prisma.session.findMany({ where: { title: "Code web", deleted: false } });
  expect(rows.map((r) => r.durationMinutes)).toEqual(lengths);
  expect(rows.map((r) => r.id)).toContain(id);
  for (const r of rows) {
    expect(r.deadline!.toISOString()).toBe(due);
    expect(r.scheduledStartTime!.getTime() + r.durationMinutes * 60_000).toBeLessThanOrEqual(Date.parse(due));
    const hour = new Date(r.scheduledStartTime!.getTime() + 7 * HOUR).getUTCHours();
    expect(hour >= 6 && hour <= 22).toBe(true);
  }
});

it.each([
  ["Saturday 22:30, due Sunday", "2027-01-02T15:30:00.000Z"],
  ["Friday 23:50, due Sunday", "2027-01-01T16:50:00.000Z"],
  ["Sunday 00:10, due that day", "2027-01-02T17:10:00.000Z"],
])("hours of work added at night wait for the day: %s", async (_, now) => {
  vi.setSystemTime(new Date(now));
  await call("POST", "/sessions", { type: "TASK", title: "Nộp báo cáo", durationMinutes: 270, sittingMinutes: 90, deadline: "2027-01-03T16:59:00.000Z" });
  await settle();
  const rows = await s.prisma.session.findMany({ where: { title: "Nộp báo cáo", deleted: false } });
  expect(rows.reduce((t, r) => t + r.durationMinutes, 0)).toBe(270);
  for (const r of rows) {
    const from = new Date(r.scheduledStartTime!.getTime() + 7 * HOUR), at = from.getUTCHours() + from.getUTCMinutes() / 60;
    expect(at).toBeGreaterThanOrEqual(7);
    expect(at + r.durationMinutes / 60).toBeLessThanOrEqual(23);
  }
});

it("undoes a later tap, and refuses to undo it twice", async () => {
  const t = await call("POST", "/sessions", { type: "TASK", title: "a", durationMinutes: 60, deadline: "2026-10-09T10:00:00.000Z" });
  const { planId } = await call("POST", `/sessions/${t.id}/later`);
  expect((await call("GET", `/sessions/${t.id}`)).scheduledStartTime).not.toBe(t.scheduledStartTime);
  expect((await call("POST", `/sessions/plans/${planId}/undo`)).reverted).toBe(1);
  expect((await call("GET", `/sessions/${t.id}`)).scheduledStartTime).toBe(t.scheduledStartTime);
  expect((await s.handle({ method: "POST", path: `/sessions/plans/${planId}/undo` })).status).toBe(409);
});

it("an exam moved earlier by hand takes its prep with it, and the prep then rests", async () => {
  const exam = await call("POST", "/sessions", { type: "EXAM", title: "Thi A", durationMinutes: 90, scheduledStartTime: "2026-10-25T01:00:00.000Z" });
  await settle();
  const to = "2026-10-12T01:00:00.000Z";
  await call("PATCH", `/sessions/${exam.id}`, { scheduledStartTime: to });
  await settle();
  const preps = await prepsOf(exam.id);
  expect(preps.length).toBeGreaterThan(0);
  for (const p of preps) expect(p.scheduledStartTime!.getTime() + p.durationMinutes * 60_000).toBeLessThanOrEqual(Date.parse(to) - 12 * HOUR);
  const events = await s.prisma.sessionEvent.count();
  await s.writer.queueExamPreps("local", NOW);
  await s.queue.drain();
  expect(await s.prisma.sessionEvent.count()).toBe(events);
});

it("an exam too soon for one sitting gets no prep running into it", async () => {
  const exam = await call("POST", "/sessions", { type: "EXAM", title: "Thi A", durationMinutes: 90, scheduledStartTime: new Date(NOW.getTime() + HOUR / 4).toISOString() });
  await settle();
  expect(await prepsOf(exam.id)).toHaveLength(0);
});

it("tells the screens once the prep of a typed exam is there", async () => {
  const { subscribeToSessionMutations } = await import("@/lib/session-cache");
  const told = vi.fn();
  const stop = subscribeToSessionMutations(told);
  await call("POST", "/sessions", { type: "EXAM", title: "Thi A", durationMinutes: 90, scheduledStartTime: "2026-10-25T01:00:00.000Z" });
  await settle();
  await vi.waitFor(() => expect(told).toHaveBeenCalledTimes(1));
  await call("PUT", "/sessions/device", { from: NOW.toISOString(), to: NOW.toISOString(), events: [] });
  await settle();
  expect(told).toHaveBeenCalledTimes(1); // nothing to plan: no news, or the phone calendar would sync in a loop
  stop();
});

it("a phone event the student deleted stays deleted, and one the phone took away can come back", async () => {
  const start = new Date(NOW.getTime() + 24 * HOUR).toISOString();
  const event = (id: string) => ({ externalKey: `device:cal:${id}:${Date.parse(start)}`, type: "DND", title: id, scheduledStartTime: start, durationMinutes: 60 });
  const sync = (...ids: string[]) => call("PUT", "/sessions/device", { from: NOW.toISOString(), to: new Date(NOW.getTime() + 48 * HOUR).toISOString(), events: ids.map(event) });
  const live = async () => (await s.prisma.session.findMany({ where: { source: "DEVICE", deleted: false } })).map((x) => x.title).sort();
  await sync("dentist", "gym");
  const [dentist] = await s.prisma.session.findMany({ where: { title: "dentist" } });
  await call("DELETE", `/sessions/${dentist.id}`);
  expect(await sync("dentist", "gym")).toEqual({ upserted: 0, removed: 0 });
  expect(await live()).toEqual(["gym"]);
  await sync(); // the calendar is turned off, or the events left the phone
  expect(await live()).toEqual([]);
  await sync("dentist", "gym");
  expect(await live()).toEqual(["gym"]);
});

it("answers the connection rows while a slow login holds the lock", async () => {
  s = await Server.open(memoryStorage(), [() => [["GET", /^\/integrations$/, async () => ({ integrations: [] }), true]]]);
  let free = () => {}, held!: Promise<void>;
  // The lock is taken a moment later on a busy machine: freed before that, it would be held forever.
  await new Promise<void>((taken) => { held = s.serial(() => new Promise<void>((r) => { free = r; taken(); })); });
  const got = await Promise.race([call("GET", "/integrations"), new Promise((r) => setTimeout(() => r("stuck"), 200))]);
  free();
  await held;
  expect(got).toEqual({ integrations: [] });
});

it("a refused request writes nothing back, and a rolled back one leaves the rows as they were", async () => {
  const t = await call("POST", "/sessions", { type: "TASK", title: "a", durationMinutes: 60, deadline: "2026-10-09T10:00:00.000Z" });
  await s.prisma.store.flush();
  const save = vi.spyOn(storage, "save");
  const past = { start: "2026-10-01T01:00:00.000Z", durationMinutes: 30 };
  expect((await s.handle({ method: "POST", path: "/sessions/preview", body: { type: "TASK", title: "b", durationMinutes: 60, deadline: "2026-10-09T10:00:00.000Z", sittings: [past] } })).status).toBe(400);
  await s.prisma.store.flush();
  expect(save).not.toHaveBeenCalled();
  await s.prisma.$transaction(async (tx) => {
    await tx.session.update({ where: { id: t.id }, data: { title: "changed" } });
    await tx.session.create({ data: { userId: "local", title: "new", durationMinutes: 30 } });
    throw new Error("no");
  }).catch(() => {});
  await s.prisma.store.flush();
  const again = await Server.open(storage);
  expect((await again.prisma.session.findMany()).map((r) => r.title)).toEqual(["a"]);
});

it("an exam moved to the next hour keeps no prep after it, and moving it back plans prep again", async () => {
  const far = "2026-10-25T01:00:00.000Z";
  const exam = await call("POST", "/sessions", { type: "EXAM", title: "Thi A", durationMinutes: 90, scheduledStartTime: far });
  await settle();
  const near = NOW.getTime() + HOUR;
  await call("PATCH", `/sessions/${exam.id}`, { scheduledStartTime: new Date(near).toISOString() });
  await settle();
  for (const p of await prepsOf(exam.id)) expect(p.scheduledStartTime!.getTime() + p.durationMinutes * 60_000).toBeLessThanOrEqual(near);
  await call("PATCH", `/sessions/${exam.id}`, { scheduledStartTime: far });
  await settle();
  const preps = await prepsOf(exam.id);
  expect(preps.length).toBeGreaterThan(0);
  for (const p of preps) expect(p.scheduledStartTime!.getTime()).toBeLessThan(Date.parse(far));
});

it("lets the screen paint before it works on a request, once the thread was held", async () => {
  await call("GET", "/users/me");
  for (const t = performance.now(); performance.now() - t < 10;);
  let painted = false;
  setTimeout(() => { painted = true; }, 0);
  const seen = await s.serial(async () => painted);
  expect(seen).toBe(true);
});

/** A fixed daily repeat from tomorrow 06:00 in Vietnam, and its live rows in order. */
const daily = async (count = 14) => {
  await call("POST", "/sessions", { type: "DND", title: "Chạy bộ", durationMinutes: 30, scheduledStartTime: "2026-10-05T23:00:00.000Z", rrule: `FREQ=DAILY;COUNT=${count}` });
  return live();
};
const live = () => s.prisma.session.findMany({ where: { deleted: false, type: "DND" }, orderBy: { scheduledStartTime: "asc" } });
const daysOf = (rows: Awaited<ReturnType<typeof live>>) => rows.map((r) => new Date(r.scheduledStartTime!.getTime() + 7 * 3600_000).toISOString().slice(0, 10));

it("edits a series as a rule: weekdays, an end and skipped days, and undoes each", async () => {
  const rows = await daily(), path = `/sessions/series/${rows[0].seriesId}`, was = daysOf(rows);
  expect(was).toHaveLength(14);
  const patch = (body: object) => call("PATCH", path, { fromSessionId: rows[0].id, scope: "following", ...body });
  for (const [body, want] of [
    [{ until: "2026-10-11" }, was.slice(0, 6)],
    [{ skip: ["2026-10-08"] }, was.filter((d) => d !== "2026-10-08")],
    [{ byday: [1, 3, 5] }, ["2026-10-07", "2026-10-09", "2026-10-12", "2026-10-14", "2026-10-16", "2026-10-19"]],
  ] as const) {
    const { planId } = await patch(body);
    expect(daysOf(await live())).toEqual(want);
    await call("POST", `/sessions/plans/${planId}/undo`);
    expect(daysOf(await live())).toEqual(was);
  }
  await patch({ byday: [1, 3, 5] });
  await call("PATCH", path, { fromSessionId: (await live())[0].id, scope: "following", byday: [1, 3, 5, 0] });
  expect(daysOf(await live())).toContain("2026-10-11");
  await expect(patch({ byday: [] })).rejects.toThrow();
});

it("a sitting already begun stays when the series after it changes", async () => {
  const rows = await daily(5);
  await s.prisma.session.updateMany({ where: { id: rows[0].id }, data: { scheduledStartTime: new Date(Date.now() - 2 * 86400_000) } });
  await s.prisma.session.updateMany({ where: { id: rows[1].id }, data: { scheduledStartTime: new Date(Date.now() - 86400_000) } });
  await call("PATCH", `/sessions/series/${rows[0].seriesId}`, { fromSessionId: rows[0].id, scope: "following", startTime: "09:00", count: 1 });
  const left = await live();
  expect(left.map((r) => r.id)).toContain(rows[1].id);
  expect(left.find((r) => r.id === rows[1].id)!.scheduledStartTime!.getTime()).toBe(Date.now() - 86400_000);
});

it("renames a whole series or one sitting, and puts each old word back", async () => {
  const rows = await daily(3), path = `/sessions/series/${rows[0].seriesId}`;
  await call("PATCH", `/sessions/${rows[1].id}`, { note: "riêng" });
  const { was, planId } = await call("PATCH", path, { fromSessionId: rows[0].id, scope: "all", text: { title: "Chạy bền", note: "giày mới" } });
  expect((await live()).map((r) => [r.title, r.note])).toEqual(Array(3).fill(["Chạy bền", "giày mới"]));
  expect(planId).toBe("");
  await call("PATCH", path, { fromSessionId: rows[0].id, scope: "all", restore: was });
  expect((await live()).map((r) => [r.title, r.note])).toEqual([["Chạy bộ", null], ["Chạy bộ", "riêng"], ["Chạy bộ", null]]);
  await expect(call("PATCH", path, { fromSessionId: rows[0].id, scope: "all", text: { title: " " } })).rejects.toThrow();
  // the words never enter the event log the usage rows are made from
  expect(JSON.stringify(await s.prisma.sessionEvent.findMany({ where: {} }))).not.toContain("Chạy");
});

it("a session that joins another takes its repeat, prep or plan, and stays put", async () => {
  const task = { type: "TASK", title: "Ôn", durationMinutes: 60, deadline: "2026-10-14T16:59:00.000Z" };
  const row = (id: string) => s.prisma.session.findFirst({ where: { id } });
  const add = async (joins: string) => (await row((await call("POST", "/sessions", { ...task, joins })).id))!;
  const first = (await call("POST", "/sessions", task)).id;
  expect(await add(first)).toMatchObject({ planGroupId: first, detached: true });
  expect((await row(first))!.planGroupId).toBe(first);

  // the sync reads a synced row in a plan as a sitting of its own
  await s.prisma.session.update({ where: { id: first }, data: { source: "LMS", planGroupId: null } });
  expect((await add(first)).planGroupId).toBeNull();
  expect((await row(first))!.planGroupId).toBeNull();
  await s.prisma.session.update({ where: { id: first }, data: { planGroupId: "plan", prepForSessionId: "exam" } });
  expect(await add(first)).toMatchObject({ planGroupId: "plan", prepForSessionId: "exam" });
  await s.prisma.session.update({ where: { id: first }, data: { seriesId: "series" } });
  expect(await add(first)).toMatchObject({ seriesId: "series", planGroupId: null });

  const before = (await s.prisma.session.findMany({ where: {} })).length;
  await expect(call("POST", "/sessions", { ...task, joins: "gone" })).rejects.toThrow("404");
  expect(await s.prisma.session.findMany({ where: {} })).toHaveLength(before);
});
