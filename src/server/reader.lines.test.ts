// One line that says an item and then changes it, an exam with the student's own study, and "không nhắc".
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { Server } from "./index";
import { memoryStorage } from "./prisma/store";
import { editFields, readerRoutes } from "./reader";

vi.mock("@/zen/lib/store", () => import("../../test/mocks/store"));
vi.stubGlobal("__DEV__", false);
let s: Server;
beforeAll(async () => {
  vi.useFakeTimers({ now: new Date("2026-11-17T03:00:00.000Z"), toFake: ["Date"] }); // Tuesday 10:00 in Vietnam
  s = await Server.open(memoryStorage(), [readerRoutes]);
});
afterAll(() => void vi.useRealTimers());
const items = async (text: string) => {
  const res = (await s.handle({ method: "POST", path: "/nlu/read", body: { text, source: "typed" }, query: {} })) as { data: { data: { items: Record<string, unknown>[] } } };
  return res.data.data.items;
};

it.each([
  ["viết luận 6 tiếng trước cn, thêm 1 giờ, tối, ở nhà", { title: "Viết luận", durationMinutes: 420, windows: ["NIGHT"], location: "nhà", deadline: "2026-11-22 23:59" }],
  ["họp nhóm mai 9h, dời sang 10h, thêm 30p", { title: "Họp nhóm", startsAt: "2026-11-18 10:00", durationMinutes: 90 }],
  ["họp nhóm mai 9h, thêm 30'", { title: "Họp nhóm", startsAt: "2026-11-18 09:00", durationMinutes: 90 }],
  ["học toán mai 2 tiếng, bớt 30p", { title: "Học toán", durationMinutes: 90 }],
  ["gym mỗi t2 t4 t6 18h trong 2 tuần, 19h, thêm t7", { title: "Gym", startsAt: "2026-11-18 19:00", rrule: expect.stringContaining("BYDAY=MO,WE,FR,SA") }],
])("%s is one item", async (text, want) => {
  const got = await items(text);
  expect(got).toHaveLength(1);
  expect(got[0]).toMatchObject(want);
});

it("a change after two items is on the last one", async () => {
  const got = await items("họp mai 9h, học lý t6, thêm 30p");
  expect(got.map((i) => [i.title, i.durationMinutes]).sort()).toEqual([["Học lý", 90], ["Họp", 60]]);
});

it.each([["mua sữa, thêm 2 quả trứng", 1], ["họp mai 9h, đổi pin", 2], ["đi chợ, thêm 30p học anh", 2]])("%s changes nothing", async (text, n) => {
  const got = await items(text);
  expect(got).toHaveLength(n);
});

it.each(["thi giải tích 25/11 8h, ôn 4 tiếng", "thi giải tích 25/11 8h sáng, ôn 4 tiếng trước đó", "thi giải tích 25/11 8h và ôn giải tích 4 tiếng"])("%s has one prep, of the length said", async (text) => {
  const got = await items(text);
  expect(got.map((i) => [i.type, i.durationMinutes])).toEqual([["EXAM", 120], ["TASK", 240]]);
});

it("study for another subject stays its own task", async () => {
  expect((await items("thi giải tích 25/11 8h, ôn lý 2 tiếng")).map((i) => i.title)).toContain("Ôn lý");
});

it.each(["họp mai 9h không nhắc", "không nhắc họp mai 9h", "họp mai 9h, khỏi nhắc"])("%s has no reminder", async (text) => {
  expect(await items(text)).toMatchObject([{ title: "Họp", reminderMinutes: [0] }]);
});

it("an edit line turns the reminder off, the default one too", () => {
  for (const text of ["không nhắc", "tắt nhắc", "bỏ nhắc nhở"]) expect(editFields({ text, source: "typed", title: "Họp" } as never)).toEqual({ reminders: [0] });
});
