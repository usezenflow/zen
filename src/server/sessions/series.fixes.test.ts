import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { memoryStorage } from "../prisma/store";
import { Server } from "../index";
import { seriesDayChanges } from "@/shared";

vi.stubGlobal("__DEV__", false);
// 10:00 on 5 Oct in Saigon, a Monday.
const NOW = new Date("2026-10-05T03:00:00.000Z");
const MIN = 60_000;
let s: Server;

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  s = await Server.open(memoryStorage());
  await s.prisma.user.update({ where: { id: "local" }, data: { timezone: "Asia/Saigon" } });
});
afterEach(() => vi.useRealTimers());

// The reply's data is loosely typed: each test reads only the fields it names.
type Reply = { status: number; data: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const call = (method: string, path: string, body?: unknown): Promise<Reply> =>
  s.handle({ method, path, body, query: {} }) as Promise<Reply>;

/** The live rows of a series, earliest first. */
async function series(seriesId: string) {
  const rows = await s.prisma.session.findMany({ where: { userId: "local", seriesId, deleted: false } });
  return rows.sort((a, b) => a.scheduledStartTime!.getTime() - b.scheduledStartTime!.getTime());
}

/** A daily fixed series of `count` sittings, the first at 20:00 Saigon on `day`. */
async function dailySeries(count: number, day = "2026-10-05") {
  const first = Date.parse(`${day}T20:00:00+07:00`);
  const res = await call("POST", "/sessions", {
    type: "LECTURE",
    title: "Series",
    durationMinutes: 60,
    scheduledStartTime: new Date(first).toISOString(),
    rrule: `FREQ=DAILY;COUNT=${count}`,
  });
  expect(res.status).toBe(200);
  const rows = await series(res.data.data.seriesId);
  return { seriesId: res.data.data.seriesId as string, rows };
}

const patch = (seriesId: string, body: Record<string, unknown>) => call("PATCH", `/sessions/series/${seriesId}`, body);

it("refuses a stated task that cannot fit its deadline instead of shortening it", async () => {
  // 210 minutes, NOON only, due 12:20 today: no room for the whole task.
  const body = { type: "TASK", title: "Long", durationMinutes: 210, windows: ["NOON"], deadline: "2026-10-05T05:20:00.000Z" };
  const prev = await call("POST", "/sessions/preview", body);
  expect(prev.status).toBe(200);
  expect(prev.data.data.slots).toEqual([]);
  const made = await call("POST", "/sessions", body);
  expect(made.status).toBe(409);
  expect((await s.prisma.session.findMany({ where: { userId: "local", title: "Long" } })).length).toBe(0);
});

it("still cuts a guessed length to fit the deadline", async () => {
  const made = await call("POST", "/sessions", {
    type: "TASK",
    title: "Guess",
    durationMinutes: 210,
    durationGuessed: true,
    windows: ["NOON"],
    deadline: "2026-10-05T05:20:00.000Z",
  });
  expect(made.status).toBe(200);
  expect(made.data.data.durationMinutes).toBeLessThan(210);
});

it("a series edit with a clock never moves a sitting into the past", async () => {
  // Today's 20:00 sitting and tomorrow's; 04:00 is already behind 10:00 today.
  const { seriesId, rows } = await dailySeries(2);
  const res = await patch(seriesId, { fromSessionId: rows[0].id, scope: "following", startTime: "04:00" });
  expect(res.status).toBe(200);
  const after = await series(seriesId);
  expect(after[0].scheduledStartTime!.getTime()).toBe(rows[0].scheduledStartTime!.getTime());
  expect(after.every((r) => r.scheduledStartTime!.getTime() >= NOW.getTime())).toBe(true);
  // Tomorrow's sitting still takes the new clock.
  expect(after[1].scheduledStartTime!.getTime()).toBe(Date.parse("2026-10-06T04:00:00+07:00"));
});

it("one sitting takes the clock said for it, even one already past", async () => {
  const { seriesId, rows } = await dailySeries(2);
  await patch(seriesId, { fromSessionId: rows[0].id, scope: "one", startTime: "09:00" });
  expect((await series(seriesId))[0].scheduledStartTime!.getTime()).toBe(Date.parse("2026-10-05T09:00:00+07:00"));
});

it("undo of an older plan leaves a row a newer plan changed", async () => {
  const { seriesId, rows } = await dailySeries(2, "2026-10-06");
  const a = await patch(seriesId, { fromSessionId: rows[0].id, scope: "following", durationMinutes: 90 });
  const b = await patch(seriesId, { fromSessionId: rows[0].id, scope: "following", durationMinutes: 120 });
  const undoA = await call("POST", `/sessions/plans/${a.data.data.planId}/undo`);
  expect(undoA.data.data.reverted).toBe(0);
  expect((await series(seriesId)).map((r) => r.durationMinutes)).toEqual([120, 120]);
});

it("undoing newest first returns the series exactly to its start", async () => {
  const { seriesId, rows } = await dailySeries(2, "2026-10-06");
  const a = await patch(seriesId, { fromSessionId: rows[0].id, scope: "following", durationMinutes: 90 });
  const b = await patch(seriesId, { fromSessionId: rows[0].id, scope: "following", durationMinutes: 120 });
  await call("POST", `/sessions/plans/${b.data.data.planId}/undo`);
  expect((await series(seriesId)).map((r) => r.durationMinutes)).toEqual([90, 90]);
  await call("POST", `/sessions/plans/${a.data.data.planId}/undo`);
  expect((await series(seriesId)).map((r) => r.durationMinutes)).toEqual([60, 60]);
});

it("undo of a one-scope edit clears the detached flag it set", async () => {
  const { seriesId, rows } = await dailySeries(2, "2026-10-06");
  const edit = await patch(seriesId, { fromSessionId: rows[1].id, scope: "one", durationMinutes: 90 });
  expect((await series(seriesId))[1].detached).toBe(true);
  await call("POST", `/sessions/plans/${edit.data.data.planId}/undo`);
  const back = (await series(seriesId))[1];
  expect(back.detached).toBe(false);
  expect(back.durationMinutes).toBe(60);
});

it("a following edit made on a detached row still applies to that row", async () => {
  const { seriesId, rows } = await dailySeries(3, "2026-10-06");
  await patch(seriesId, { fromSessionId: rows[1].id, scope: "one", durationMinutes: 90 });
  const res = await patch(seriesId, { fromSessionId: rows[1].id, scope: "following", startTime: "18:00" });
  expect(res.status).toBe(200);
  const after = await series(seriesId);
  expect(after[1].scheduledStartTime!.getTime()).toBe(Date.parse("2026-10-07T18:00:00+07:00"));
  // the row before the edit stays put
  expect(after[0].scheduledStartTime!.getTime()).toBe(rows[0].scheduledStartTime!.getTime());
});

it("undo restores a sitting that starts exactly now", async () => {
  // A sitting at exactly 10:00 is not yet past: undo must still revert it.
  const first = await call("POST", "/sessions", {
    type: "LECTURE",
    title: "Now",
    durationMinutes: 60,
    scheduledStartTime: NOW.toISOString(),
    rrule: "FREQ=DAILY;COUNT=2",
  });
  expect(first.status).toBe(200);
  const rows = await series(first.data.data.seriesId);
  const edit = await patch(first.data.data.seriesId, { fromSessionId: rows[0].id, scope: "one", durationMinutes: 90 });
  await call("POST", `/sessions/plans/${edit.data.data.planId}/undo`);
  expect((await series(first.data.data.seriesId))[0].durationMinutes).toBe(60);
});

it("a count below the sittings before the edited one drops no earlier day", () => {
  const days = ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04", "2026-10-05"];
  const { drop } = seriesDayChanges(days, "2026-10-04", { count: 2 });
  expect([...drop].filter((d) => d < "2026-10-04")).toEqual([]);
  expect([...drop].sort()).toEqual(["2026-10-04", "2026-10-05"]);
});

void MIN;

it("a task fits an hour free between two classes, and keeps 15 minutes clear when it can", async () => {
  const lecture = (at: string, durationMinutes: number) => call("POST", "/sessions", { type: "LECTURE", title: "Class", durationMinutes, scheduledStartTime: `2026-10-05T${at}:00+07:00` });
  const task = async () => {
    const res = await call("POST", "/sessions/preview", { type: "TASK", title: "Read", durationMinutes: 60, deadline: "2026-10-05T21:00:00+07:00", notBefore: "2026-10-05T12:00:00+07:00" });
    return res.data.data.slots.map((x: { start: string }) => new Date(Date.parse(x.start) + 7 * 60 * MIN).toISOString().slice(11, 16));
  };
  await lecture("12:00", 180); // to 15:00
  await lecture("16:00", 300); // to 21:00: only 15:00 to 16:00 is free
  expect(await task()).toEqual(["15:00"]);
});
