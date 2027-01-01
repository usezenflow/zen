// Guessed lengths: exam study is one size wherever it comes from, and the student's own corrections teach the rest.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Server } from "./index";
import { prepSize } from "./prep/sizing";
import { memoryStorage } from "./prisma/store";
import { kvSet, reset as resetKv } from "../../test/mocks/store";
import { readerRoutes } from "./reader";

vi.mock("@/zen/lib/store", () => import("../../test/mocks/store"));
vi.stubGlobal("__DEV__", false);
let s: Server;
beforeEach(async () => {
  vi.useFakeTimers({ now: new Date("2026-11-17T03:00:00.000Z"), toFake: ["Date"] }); // Tuesday 10:00 in Vietnam
  resetKv();
  s = await Server.open(memoryStorage(), [readerRoutes]);
});
afterEach(() => void vi.useRealTimers());

const call = async (method: string, path: string, body?: unknown) => {
  const res = await s.handle({ method, path, body, query: {} });
  if (res.status >= 400) throw new Error(`${method} ${path} ${res.status} ${JSON.stringify(res.data)}`);
  return (res.data as { data: any }).data;
};
const settle = async () => {
  await s.serial(async () => {});
  await s.queue.drain();
};
const first = async (text: string) => (await call("POST", "/nlu/read", { text, source: "typed" })).items[0] as { durationMinutes: number; sittingMinutes?: number; title: string };
const total = (mult = 1) => prepSize({ kind: "EXAM", title: "Hóa học", mult }).workMinutes;

it("a guessed study for an exam nobody saved is the size of that exam's plan", async () => {
  expect((await first("ôn thi hóa học")).durationMinutes).toBe(total());
});

it("a said length and a said count of sessions stand", async () => {
  expect((await first("ôn thi hóa học 2 tiếng")).durationMinutes).toBe(120);
  expect((await first("ôn thi hóa học 5 buổi")).durationMinutes).toBe(450);
});

it("study due before a day ends the day before it, as the exam is that day", async () => {
  const due = async (text: string) => ((await call("POST", "/nlu/read", { text, source: "typed" })).items[0] as { deadline: string }).deadline;
  expect(await due("ôn thi hóa học 3 buổi trước 27/11")).toBe("2026-11-26 23:59");
  expect(await due("ôn thi hóa học trước ngày 27/11")).toBe("2026-11-26 23:59");
  expect(await due("ôn thi hóa học trước thứ 6")).toBe("2026-11-19 23:59");
  expect(await due("ôn thi hóa học hạn 27/11")).toBe("2026-11-27 23:59");
  expect(await due("ôn thi hóa học trước một tuần")).toBe("2026-11-27 23:59"); // "a week ahead", not "before mốt"
  expect(await due("ôn thi hóa học trước 17/11")).toBe("2026-11-17 23:59"); // today: nothing is left before it
  expect(await due("viết báo cáo trước 27/11")).toBe("2026-11-27 23:59");
});

it("plain study with no exam named keeps the reader's length", async () => {
  expect((await first("ôn bài")).durationMinutes).toBe(180);
});

it("study named after a saved exam takes its credits and format, and is one sitting once the plan is there", async () => {
  await s.prisma.portalSection.create({ data: { scheduleStudyUnitId: "u1", credits: 2, examFormat: "Trắc nghiệm" } as never });
  const exam = await s.prisma.session.create({ data: { userId: "local", type: "EXAM", source: "PORTAL", title: "Hóa học", durationMinutes: 90, scheduledStartTime: new Date("2026-12-05T01:00:00.000Z"), scheduleStudyUnitId: "u1" } as never });
  expect((await first("ôn thi hóa học")).durationMinutes).toBe(prepSize({ kind: "EXAM", title: "Hóa học", examFormat: "Trắc nghiệm", credits: 2 }).workMinutes);
  await call("POST", "/sessions", { type: "TASK", title: "Ôn Hóa học", durationMinutes: 180, deadline: "2026-12-04T10:00:00.000Z", prepForSessionId: exam.id });
  await settle();
  expect(await first("ôn thi hóa học")).toMatchObject({ durationMinutes: 90, sittingMinutes: 90 });
});

const chore = async (title: string, corrected?: number) => {
  const item = await first(title);
  const made = await call("POST", "/sessions", { type: "TASK", title: item.title, durationMinutes: item.durationMinutes, durationGuessed: true, deadline: "2026-11-24T16:00:00.000Z" });
  if (corrected) await call("PATCH", `/sessions/${made.id}`, { durationMinutes: corrected });
  return item.durationMinutes;
};

it("a chore corrected to a shorter length five times is guessed shorter", async () => {
  const guess = await chore("dọn phòng", 30);
  for (let i = 0; i < 4; i++) await chore("dọn phòng", 30);
  expect(guess).toBeGreaterThan(30);
  expect((await first("dọn phòng")).durationMinutes).toBe(30);
});

it("guesses left untouched teach nothing", async () => {
  const guess = await chore("dọn phòng");
  for (let i = 0; i < 5; i++) await chore("dọn phòng");
  expect((await first("dọn phòng")).durationMinutes).toBe(guess);
});

it("a finished task teaches its length, and a plan with a sitting still open does not", async () => {
  const guess = await chore("dọn phòng");
  const row = (data: object) => s.prisma.session.create({ data: { userId: "local", type: "TASK", source: "USER", title: "Dọn phòng", durationMinutes: 15, guessed: true, deadline: new Date("2026-11-24T16:00:00.000Z"), ...data } as never });
  const done = { completedAt: new Date("2026-11-16T03:00:00.000Z") };
  for (let i = 0; i < 5; i++) {
    await row({ planGroupId: `plan${i}`, ...done });
    await row({ planGroupId: `plan${i}` });
  }
  expect((await first("dọn phòng")).durationMinutes).toBe(guess);
  for (let i = 0; i < 5; i++) await row(done);
  expect((await first("dọn phòng")).durationMinutes).toBeLessThan(guess);
});

it("a course failed before gets longer study", async () => {
  const mark = { scheduleStudyUnitId: "u", yearStudy: "2025-2026", termId: "HK01", curriculumId: null, curriculumName: "Hóa học", credits: 3, score10: 3, score4: 0, letter: "F", passed: false, note: null };
  await kvSet("marks", JSON.stringify({ marks: [mark], terms: [], studentId: null, faculty: null, major: null, ranking: null, gpa4: null, gpa10: null, creditsEarned: null }));
  expect((await first("ôn thi hóa học")).durationMinutes).toBeGreaterThan(total());
});

it("an exam with a report and slides to make keeps the size of each", async () => {
  const { items } = (await call("POST", "/nlu/read", { text: "thi hóa học 27/11 8h, làm báo cáo và slide", source: "typed" })) as { items: { title: string; examKey?: string; type: string; durationMinutes: number }[] };
  const made = items.filter((i) => i.examKey && i.type === "TASK");
  expect(made.map((i) => i.durationMinutes).sort()).toEqual([270, 90]);
});

it("a day added to a repeat of guessed length is guessed too", async () => {
  const made = await call("POST", "/sessions", { type: "TASK", title: "Dọn phòng", durationMinutes: 60, durationGuessed: true, rrule: "FREQ=WEEKLY;BYDAY=WE", deadline: "2026-11-24T16:00:00.000Z" });
  const rows = () => s.prisma.session.findMany({ where: { title: "Dọn phòng", deleted: false } });
  const had = (await rows()).length;
  await call("PATCH", `/sessions/series/${(await rows())[0].seriesId}`, { fromSessionId: made.id, scope: "following", byday: [3, 5] });
  const now = await rows();
  expect(now.length).toBeGreaterThan(had);
  expect(now.every((r) => r.guessed)).toBe(true);
});

it("tasks saved before guesses were marked teach nothing until they are finished", async () => {
  const guess = await chore("dọn phòng");
  for (let i = 0; i < 5; i++) {
    const { id } = await s.prisma.session.create({ data: { userId: "local", type: "TASK", source: "USER", title: "Dọn phòng", durationMinutes: 15, deadline: new Date("2026-11-24T16:00:00.000Z") } as never });
    delete s.prisma.store.rows("session").find((r) => r.id === id)!.guessed;
  }
  expect((await first("dọn phòng")).durationMinutes).toBe(guess);
});

it("a new length for a whole repeat is the student's", async () => {
  const made = await call("POST", "/sessions", { type: "TASK", title: "Dọn phòng", durationMinutes: 60, durationGuessed: true, rrule: "FREQ=WEEKLY;BYDAY=WE", deadline: "2026-11-24T16:00:00.000Z" });
  const row = (await s.prisma.session.findUnique({ where: { id: made.id } }))!;
  await call("PATCH", `/sessions/series/${row.seriesId}`, { fromSessionId: made.id, scope: "following", durationMinutes: 30 });
  const rows = await s.prisma.session.findMany({ where: { title: "Dọn phòng", deleted: false } });
  expect(rows.map((r) => [r.durationMinutes, r.guessed])).toEqual(rows.map(() => [30, false]));
});

it("a task cut short by continue stays one guessed plan", async () => {
  const made = await call("POST", "/sessions", { type: "TASK", title: "Dọn phòng", durationMinutes: 60, durationGuessed: true, deadline: "2026-11-24T16:00:00.000Z" });
  vi.setSystemTime(new Date(Date.parse(made.scheduledStartTime) + 30 * 60_000));
  await call("POST", `/sessions/${made.id}/continue`);
  const rows = await s.prisma.session.findMany({ where: { title: "Dọn phòng", deleted: false } });
  expect(rows.map((r) => [r.planGroupId, r.guessed])).toEqual([[made.id, true], [made.id, true]]);
});

it("study for a typed exam far off waits for the days a synced exam's would, and near ones start now", async () => {
  const study = async (text: string) => ((await call("POST", "/nlu/read", { text, source: "typed" })) as { items: { type: string; examKey?: string; notBefore?: string }[] }).items.find((i) => i.examKey && i.type === "TASK")!;
  expect((await study("thi hóa học 10/1 8h")).notBefore).toBe("2026-12-31 00:00");
  expect((await study("thi hóa học 10/1 8h, ôn 4 tiếng")).notBefore).toBe("2026-12-31 00:00");
  expect((await study("thi hóa học 20/11 8h")).notBefore).toBeUndefined();
});

it("study names a saved exam two months off", async () => {
  await call("POST", "/sessions", { type: "EXAM", title: "Thi hóa học", durationMinutes: 90, scheduledStartTime: "2027-01-18T01:00:00.000Z" });
  await settle();
  const item = (await call("POST", "/nlu/read", { text: "ôn thi hóa học", source: "typed" })).items[0] as { deadline?: string; prepFor?: { title: string } };
  expect([item.prepFor?.title, item.deadline]).toEqual(["Thi hóa học", "2027-01-18 08:00"]);
});
