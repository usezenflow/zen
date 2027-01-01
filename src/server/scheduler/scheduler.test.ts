import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { memoryStorage } from "../prisma/store";
import { Server } from "../index";

vi.stubGlobal("__DEV__", false);
const H = 3_600_000;
const MON = Date.parse("2027-01-04T00:00:00.000+07:00");
const at = (day: number, hour: number) => MON + (day * 24 + hour) * H;
const clock = (day: number, hour: number) => vi.setSystemTime(new Date(at(day, hour)));
let s: Server;

beforeEach(async () => {
  vi.useFakeTimers({ now: at(0, 8), toFake: ["Date"] });
  s = await Server.open(memoryStorage());
});
afterEach(() => vi.useRealTimers());

const add = async (body: object) => {
  const res = await s.handle({ method: "POST", path: "/sessions", body: { type: "TASK", title: "Sort notes", durationMinutes: 60, ...body } });
  return (res.data as { data: { id: string } }).data.id;
};
const due = (day: number, hour = 22) => new Date(at(day, hour)).toISOString();
const rows = async () => (await s.prisma.session.findMany({ where: { deleted: false } })).sort((a, b) => +a.scheduledStartTime! - +b.scheduledStartTime!);
const startOf = async (id: string) => +(await s.prisma.session.findUnique({ where: { id } }))!.scheduledStartTime!;
const moves = () => s.prisma.sessionEvent.count({ where: { eventType: "SYSTEM_MOVE" } });

it("starts nobody finished teach nothing, and are still recorded as kept", async () => {
  for (let i = 0; i < 14; i++) await add({ deadline: due(3) });
  const before = await s.prisma.learnerState.findUnique({ where: { userId: "local" } });
  clock(3, 23);
  await s.scheduler.settleDue(new Date());
  expect(await s.prisma.learnerState.findUnique({ where: { userId: "local" } })).toEqual(before);
  expect(await s.prisma.sessionEvent.count({ where: { eventType: "KEPT" } })).toBe(14);
  expect((await rows()).filter((r) => r.proposedStartTime)).toEqual([]);
});

it("a missed task is planned again on the next day's first tick, once", async () => {
  const id = await add({ deadline: due(2) });
  const first = await startOf(id);
  clock(0, 23.5);
  await s.tick(new Date());
  expect(await startOf(id)).toBe(first);
  clock(1, 0.5);
  await s.tick(new Date());
  const again = await startOf(id);
  expect(again).toBeGreaterThanOrEqual(at(1, 0.5));
  expect(again + H).toBeLessThanOrEqual(at(2, 22));
  const logged = await moves();
  expect(logged).toBe(1);
  await s.tick(new Date());
  expect([await startOf(id), await moves()]).toEqual([again, logged]);
});

it("one missed sitting of a plan moves alone", async () => {
  await add({ durationMinutes: 180, sittingMinutes: 60, deadline: due(6) });
  const was = await rows();
  for (const [i, r] of was.entries()) await s.prisma.session.update({ where: { id: r.id }, data: { scheduledStartTime: new Date(at([0, 2, 3][i], 19)) } });
  clock(1, 7);
  await s.tick(new Date());
  expect(await startOf(was[0].id)).toBeGreaterThanOrEqual(at(1, 7));
  expect([await startOf(was[1].id), await startOf(was[2].id)]).toEqual([at(2, 19), at(3, 19)]);
});

it.each([
  ["a repeat's day", { seriesId: "series" }],
  ["a finished task", { completedAt: new Date(at(0, 12)) }],
  ["a task past its deadline", { deadline: new Date(at(0, 23)) }],
  ["a task the student put there today", { lastMovedAt: new Date(at(1, 6)) }],
])("%s stays where it was", async (_, change) => {
  const id = await add({ deadline: due(6) });
  await s.prisma.session.update({ where: { id }, data: change });
  const first = await startOf(id);
  clock(1, 7);
  await s.tick(new Date());
  expect([await startOf(id), await moves()]).toEqual([first, 0]);
});

it("a sitting that runs past midnight is missed only on the day after it ended", async () => {
  const id = await add({ deadline: due(6) });
  await s.prisma.session.update({ where: { id }, data: { scheduledStartTime: new Date(at(0, 23.5)) } });
  for (const hour of [0.25, 9]) {
    clock(1, hour);
    await s.tick(new Date());
    expect(await startOf(id)).toBe(at(0, 23.5));
  }
  clock(2, 0.5);
  await s.tick(new Date());
  expect(await startOf(id)).toBeGreaterThanOrEqual(at(2, 0.5));
});

it("a missed task the student had moved on an earlier day is planned again", async () => {
  const id = await add({ deadline: due(6) });
  await s.prisma.session.update({ where: { id }, data: { scheduledStartTime: new Date(at(0, 19)), lastMovedAt: new Date(at(0, 10)) } });
  clock(1, 7);
  await s.tick(new Date());
  expect(await startOf(id)).toBeGreaterThanOrEqual(at(1, 7));
});

const notices = async () => ((await s.handle({ method: "GET", path: "/notifications" })).data as { data: { notifications: { title: string; content: string }[] } }).data.notifications.map((n) => [n.title, n.content]);

it.each([
  ["en", "No plans today", "Moved 1 unfinished plan."],
  ["vi", "Hôm nay không có việc", "zen đã dời 1 việc chưa xong"],
])("a day with nothing left on it still says what was moved off it (%s)", async (lang, title, body) => {
  await s.prisma.user.update({ where: { id: "local" }, data: { lang } });
  await add({ deadline: due(6) });
  await s.prisma.session.create({ data: { userId: "local", type: "DND", title: "Away", durationMinutes: 1440, scheduledStartTime: new Date(at(1, 0)) } as never });
  clock(1, 7);
  await s.tick(new Date());
  expect(await notices()).toEqual([[title, body]]);
});

it("a phone first woken after 07:15 tells of moved plans once, and says nothing when none moved", async () => {
  await add({ deadline: due(6) });
  clock(0, 9);
  await s.tick(new Date());
  expect(await notices()).toEqual([]);
  clock(1, 0.5);
  await s.tick(new Date());
  expect(await notices()).toEqual([]); // not in the middle of the night
  for (const hour of [9, 9.5, 14]) {
    clock(1, hour);
    await s.tick(new Date());
    expect(await notices()).toHaveLength(1);
  }
});

it.each([
  ["en", "Moved 1 unfinished plan."],
  ["vi", "zen đã dời 1 việc chưa xong"],
])("the 07:00 push says how many unfinished plans were moved (%s)", async (lang, body) => {
  await s.prisma.user.update({ where: { id: "local" }, data: { lang } });
  await add({ deadline: due(2) });
  clock(1, 0.5);
  await s.tick(new Date());
  clock(1, 7);
  await s.tick(new Date());
  const res = await s.handle({ method: "GET", path: "/notifications" });
  expect(JSON.stringify(res.data)).toContain(body);
});

it("work due in the morning and added late in the evening starts now, not an hour deeper into the night", async () => {
  clock(0, 21.5);
  const id = await add({ durationMinutes: 120, deadline: due(1, 8) });
  expect(await startOf(id)).toBe(at(0, 21.5));
});

it("a missed revision sitting is redone soon, not left for the eve of the exam", async () => {
  await s.handle({ method: "POST", path: "/sessions", body: { type: "EXAM", title: "Final", durationMinutes: 90, scheduledStartTime: due(12, 8) } });
  const exam = (await rows()).find((r) => r.type === "EXAM")!;
  const id = await add({ deadline: due(12, 8) });
  await s.prisma.session.update({ where: { id }, data: { prepForSessionId: exam.id } });
  await s.prisma.session.update({ where: { id }, data: { scheduledStartTime: new Date(at(0, 19)) } });
  clock(1, 7);
  await s.scheduler.replanMissed(await s.user(), new Date());
  expect(await startOf(id)).toBeLessThan(at(3, 7));
});

const prepsOf = async (examId: string) => (await rows()).filter((r) => r.prepForSessionId === examId);
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 2)); await s.queue.drain(); };
const exam = async (day: number, hour = 7.5, body: object = {}) => {
  const id = await add({ type: "EXAM", title: "Thi Vật lý", durationMinutes: 90, scheduledStartTime: new Date(at(day, hour)).toISOString(), ...body });
  await settle();
  return id;
};

it.each([20, 47, 110])("revision for an exam %i days away fills the last days before it", async (day) => {
  const starts = (await prepsOf(await exam(day))).map((r) => +r.scheduledStartTime!);
  expect(starts.length).toBeGreaterThan(1);
  expect(starts[0]).toBeGreaterThanOrEqual(at(day - 11, 0));
  expect(starts.at(-1)).toBeGreaterThanOrEqual(at(day - 3, 0));
  expect(starts.at(-1)).toBeLessThan(at(day, 0));
});

it("a big assignment due in 47 days is not packed into the days before day 30", async () => {
  await s.prep.planFor((await s.prisma.user.findUnique({ where: { id: "local" } }))!, { id: null, externalKey: "lms:assignment:1", title: "Bài tập lớn", kind: "ASSIGNMENT", deadline: new Date(at(47, 23)) }, new Date());
  const days = (await rows()).map((r) => Math.floor((+r.scheduledStartTime! - MON) / (24 * H)));
  expect(days.length).toBeGreaterThan(3);
  expect(new Set(days).size).toBe(days.length);
  expect(days[0]).toBeGreaterThanOrEqual(26);
  expect(days.at(-1)).toBeLessThanOrEqual(47);
});

it("revision past day 30 keeps its times, and nothing is put on top of it", async () => {
  const id = await exam(47);
  const was = (await prepsOf(id)).map((r) => +r.scheduledStartTime!);
  for (let i = 0; i < 6; i++) await add({ title: `Essay ${i}`, durationMinutes: 600, sittingMinutes: 120, deadline: due(45) });
  for (const day of [1, 10, 25]) { clock(day, 7); await s.tick(new Date()); }
  expect((await prepsOf(id)).map((r) => +r.scheduledStartTime!)).toEqual(was);
  const all = (await rows()).filter((r) => r.type === "TASK");
  for (const [i, r] of all.slice(1).entries()) expect(+r.scheduledStartTime!).toBeGreaterThanOrEqual(+all[i].scheduledStartTime! + all[i].durationMinutes * 60_000);
});

it("an exam too far to plan for gets its revision once it is near enough", async () => {
  const id = await exam(150);
  expect(await prepsOf(id)).toEqual([]);
  clock(60, 8);
  await s.writer.queueExamPreps("local", new Date());
  await settle();
  const preps = await prepsOf(id);
  expect(+preps[0].scheduledStartTime!).toBeGreaterThanOrEqual(at(139, 0));
});

it("the student's own study is planned again before an exam that came earlier, once", async () => {
  const ids: string[] = (await s.handle({ method: "POST", path: "/sessions", body: { type: "TASK", title: "Ôn tập: Vật lý", durationMinutes: 270, sittingMinutes: 90, deadline: new Date(at(16, 7.5)).toISOString() } }).then((r) => (r.data as { data: { createdIds: string[] } }).data.createdIds));
  const id = await exam(16, 7.5, { prepIds: ids });
  await s.prisma.session.update({ where: { id: ids[2] }, data: { scheduledStartTime: new Date(at(14, 9)) } });
  await s.handle({ method: "PATCH", path: `/sessions/${id}`, body: { scheduledStartTime: new Date(at(8, 7.5)).toISOString() } });
  await settle();
  const preps = await prepsOf(id);
  expect(preps).toHaveLength(3);
  for (const r of preps) expect(+r.scheduledStartTime! + r.durationMinutes * 60_000).toBeLessThanOrEqual(at(7, 19.5));
  const logged = await moves();
  await s.writer.queueExamPreps("local", new Date());
  await settle();
  expect(await moves()).toBe(logged);
});

it("study keeps its times when the exam moves later", async () => {
  const ids: string[] = (await s.handle({ method: "POST", path: "/sessions", body: { type: "TASK", title: "Ôn tập: Vật lý", durationMinutes: 180, sittingMinutes: 90, deadline: new Date(at(8, 7.5)).toISOString() } }).then((r) => (r.data as { data: { createdIds: string[] } }).data.createdIds));
  const id = await exam(8, 7.5, { prepIds: ids });
  const was = (await prepsOf(id)).map((r) => +r.scheduledStartTime!);
  await s.handle({ method: "PATCH", path: `/sessions/${id}`, body: { scheduledStartTime: new Date(at(12, 7.5)).toISOString() } });
  await settle();
  const preps = await prepsOf(id);
  expect(preps.map((r) => +r.scheduledStartTime!)).toEqual(was);
  expect(preps.map((r) => +r.deadline!)).toEqual([at(12, 7.5), at(12, 7.5)]);
});

const open = async () => { await s.writer.queueExamPreps("local", new Date()); await settle(); };

it("revision an older version squeezed in weeks early moves to its own days, once", async () => {
  const id = await exam(47);
  for (const [i, r] of (await prepsOf(id)).entries()) await s.prisma.session.update({ where: { id: r.id }, data: { scheduledStartTime: new Date(at(26 + i, 21)) } });
  await open();
  const starts = (await prepsOf(id)).map((r) => +r.scheduledStartTime!);
  expect(starts[0]).toBeGreaterThanOrEqual(at(36, 0));
  const logged = await moves();
  clock(1, 9);
  await open();
  expect([(await prepsOf(id)).map((r) => +r.scheduledStartTime!), await moves()]).toEqual([starts, logged]);
});

it("revision with no free day in its window is not moved again at each open", async () => {
  for (let day = 36; day < 47; day++) await s.prisma.session.create({ data: { userId: "local", type: "DND", title: "Trại", durationMinutes: 1440, scheduledStartTime: new Date(at(day, 0)) } });
  const id = await exam(47);
  await open();
  const starts = (await prepsOf(id)).map((r) => +r.scheduledStartTime!), logged = await moves();
  expect(starts.length).toBeGreaterThan(0);
  for (const hour of [9, 13, 20]) { clock(0, hour); await open(); }
  expect([(await prepsOf(id)).map((r) => +r.scheduledStartTime!), await moves()]).toEqual([starts, logged]);
});
