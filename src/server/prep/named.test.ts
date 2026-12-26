// "chuẩn bị cho họp nhóm": the saved event a new task prepares for gives its deadline.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { memoryStorage } from "../prisma/store";
import { Server } from "../index";
import { readerRoutes } from "../reader";

vi.mock("@/zen/lib/store", () => import("../../../test/mocks/store"));
vi.stubGlobal("__DEV__", false);
const NOW = new Date("2026-11-17T03:00:00.000Z"); // Tuesday 10:00 in Vietnam
let s: Server;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const call = async (method: string, path: string, body?: unknown): Promise<{ status: number; data: any }> => (await s.handle({ method, path, body, query: {} })) as { status: number; data: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const add = async (type: string, title: string, at: string, durationMinutes = 60) => {
  const res = await call("POST", "/sessions", { type, title, durationMinutes, scheduledStartTime: new Date(`${at}:00+07:00`).toISOString(), ...(type === "TASK" && { deadline: new Date("2026-12-01T00:00:00+07:00").toISOString() }) });
  expect(res.status).toBe(200);
  return res.data.data.id as string;
};
const readOne = async (text: string) => (await call("POST", "/nlu/read", { text, source: "typed" })).data.data.items[0];

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  s = await Server.open(memoryStorage(), [readerRoutes]);
  await add("DND", "Họp nhóm CNPM", "2026-11-18T14:00");
  await add("DND", "Sinh nhật Lan", "2026-11-20T18:00");
  await add("DND", "Đón mẹ", "2026-11-19T09:00");
  await add("EXAM", "Cơ sở dữ liệu", "2026-11-25T08:00", 90);
  await add("LECTURE", "Cơ sở dữ liệu", "2026-11-19T07:30", 150);
  await add("TASK", "Thuyết trình marketing", "2026-11-21T10:00");
});
afterEach(() => vi.useRealTimers());

it.each([
  ["chuẩn bị cho họp nhóm", "Họp nhóm CNPM", "2026-11-18 14:00"],
  ["chuẩn bị họp nhóm", "Họp nhóm CNPM", "2026-11-18 14:00"],
  ["chuan bi cho hop nhom", "Họp nhóm CNPM", "2026-11-18 14:00"],
  ["chuẩn bị cho buổi họp chiều mai", "Họp nhóm CNPM", "2026-11-18 14:00"],
  ["chuẩn bị slide cho họp nhóm 14h mai", "Họp nhóm CNPM", "2026-11-18 14:00"],
  ["làm slide trước buổi họp nhóm", "Họp nhóm CNPM", "2026-11-18 14:00"],
  ["mua bánh cho sinh nhật Lan", "Sinh nhật Lan", "2026-11-20 18:00"],
  ["chuẩn bị thuyết trình marketing", "Thuyết trình marketing", "2026-11-21 10:00"],
  ["ôn thi CSDL", "Cơ sở dữ liệu", "2026-11-25 08:00"],
  ["ôn csdl 2 tiếng", "Cơ sở dữ liệu", "2026-11-25 08:00"],
  ["ôn thi", "Cơ sở dữ liệu", "2026-11-25 08:00"],
  ["xem trước tiết csdl", "Cơ sở dữ liệu", "2026-11-19 07:30"],
])("%s is due when %s starts", async (text, title, deadline) => {
  const it = await readOne(text);
  expect(it).toMatchObject({ type: "TASK", deadline, prepFor: { title } });
  expect(it.startsAt).toBeUndefined();
});

it("a time said for the work itself stays", async () => {
  expect(await readOne("tối nay chuẩn bị cho họp nhóm")).toMatchObject({ prepFor: { title: "Họp nhóm CNPM" }, windows: ["NIGHT"], deadline: expect.stringMatching(/^2026-11-17/) });
});

it.each(["mua quà cho mẹ", "chuẩn bị đồ đi Đà Lạt", "gọi điện cho Lan", "họp nhóm 14h mai", "học toán 2 tiếng", "chuẩn bị bài", "nấu cơm trước 18h"])("%s names no event", async (text) => {
  expect((await readOne(text)).prepFor).toBeUndefined();
});

it("two tasks may prepare for one event, and follow it when it moves", async () => {
  const meeting = (await s.prisma.session.findFirst({ where: { title: "Họp nhóm CNPM" } }))!;
  const start = meeting.scheduledStartTime!.toISOString();
  for (const title of ["Làm slide", "In tài liệu"]) expect((await call("POST", "/sessions", { type: "TASK", title, durationMinutes: 30, deadline: start, prepForSessionId: meeting.id })).status).toBe(200);
  const later = new Date("2026-11-18T16:00:00+07:00");
  expect((await call("PATCH", `/sessions/${meeting.id}`, { scheduledStartTime: later.toISOString() })).status).toBe(200);
  const preps = await s.prisma.session.findMany({ where: { prepForSessionId: meeting.id } });
  expect(preps.map((p) => p.deadline!.getTime())).toEqual([later.getTime(), later.getTime()]);
});

it("follows an event its whole series moves, on the same day or to another, and Undo puts it back", async () => {
  const made = await call("POST", "/sessions", { type: "DND", title: "CLB Anh", durationMinutes: 60, scheduledStartTime: new Date("2026-11-19T18:00:00+07:00").toISOString(), rrule: "FREQ=WEEKLY;COUNT=2;BYDAY=TH" });
  const { id, seriesId } = made.data.data;
  const task = (await call("POST", "/sessions", { type: "TASK", title: "Soạn bài nói", durationMinutes: 30, deadline: new Date("2026-11-19T18:00:00+07:00").toISOString(), prepForSessionId: id })).data.data.id as string;
  const due = async () => {
    const t = (await s.prisma.session.findFirst({ where: { id: task } }))!;
    const event = (await s.prisma.session.findFirst({ where: { id: t.prepForSessionId! } }))!;
    expect(event.deleted).toBe(false);
    expect(t.deadline).toEqual(event.scheduledStartTime);
    return new Date(t.deadline!.getTime() + 7 * 3600_000).toISOString().slice(0, 16);
  };
  for (const [change, at] of [
    [{ startTime: "20:00" }, "2026-11-19T20:00"],
    [{ byday: [5], start: "2026-11-20", until: "2026-11-27", startTime: "19:00" }, "2026-11-20T19:00"],
  ] as const) {
    const dry = await call("PATCH", `/sessions/series/${seriesId}`, { fromSessionId: id, scope: "following", ...change, dryRun: true });
    expect(dry.data.data.spans).toHaveLength(2);
    expect(await due()).toBe("2026-11-19T18:00");
    const res = await call("PATCH", `/sessions/series/${seriesId}`, { fromSessionId: id, scope: "following", ...change });
    expect(await due()).toBe(at);
    expect((await call("POST", `/sessions/plans/${res.data.data.planId}/undo`)).status).toBe(200);
    expect(await due()).toBe("2026-11-19T18:00");
  }
});
