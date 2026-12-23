import { expect, it, vi } from "vitest";

vi.mock("@/zen/lib/store", () => import("../../test/mocks/store"));

import { SESSION_WINDOWS } from "@/shared";
import { Server } from "./index";
import { memoryStorage } from "./prisma/store";
import { editFields, readerRoutes, refOf } from "./reader";

const REF = refOf(Date.UTC(2026, 11, 21, 3)); // Monday 10:00 in Vietnam

it("answers /nlu/read in zenflow's wire types", async () => {
  const s = await Server.open(memoryStorage(), [readerRoutes]);
  const res = await s.handle({ method: "POST", path: "/api/v1/nlu/read", body: { text: "làm bài tập toán tối mai 90 phút, họp nhóm 3h chiều thứ 4", ref: REF, source: "typed" } });
  expect(res.status).toBe(200);
  const { items, mentions } = (res.data as { data: { items: { type: string; windows?: string[] }[]; mentions: { kind: string }[] } }).data;
  expect(items.length).toBeGreaterThanOrEqual(2);
  for (const it of items) {
    expect(["TASK", "ASSIGNMENT", "EXAM", "LECTURE", "DND"]).toContain(it.type);
    for (const w of it.windows ?? []) expect(SESSION_WINDOWS).toContain(w);
  }
  expect(mentions.every((m) => m.kind !== "dur")).toBe(true);
});

it("reads an edit line as the fields it changes", () => {
  expect(editFields({ text: "lùi 30 phút", ref: REF, source: "typed" })).toEqual({ shift: { minutes: 30 } });
  expect(editFields({ text: "sớm 1 tiếng", ref: REF, source: "typed" })).toEqual({ shift: { minutes: -60 } });
  expect(editFields({ text: "đổi tên thành ôn thi giải tích", ref: REF, source: "typed" })).toEqual({ title: "ôn thi giải tích" });
  expect(editFields({ text: "3h chiều mai", ref: REF, source: "typed" })).toMatchObject({ time: 15 * 60, range: { from: "2026-12-22" } });
  expect(editFields({ text: "thêm 15 phút", ref: REF, source: "typed" })).toEqual({ by: 15 });
});

const at = refOf(Date.UTC(2026, 11, 23, 3)); // Wednesday 10:00 in Vietnam
it.each<[string, object]>([
  // which way, and how far
  ["dời sớm hơn 1 tiếng", { shift: { minutes: -60 } }],
  ["đẩy lên 30 phút", { shift: { minutes: -30 } }],
  ["dời lên 1 tiếng", { shift: { minutes: -60 } }],
  ["lùi 1h30", { shift: { minutes: 90 } }],
  ["trễ 15p", { shift: { minutes: 15 } }],
  ["lùi 1 ngày", { shift: { days: 1 } }],
  ["1 hour earlier", { shift: { minutes: -60 } }],
  // a length
  ["kéo dài thêm 30 phút", { by: 30 }],
  ["shorten by 30 minutes", { by: -30 }],
  ["-30 phút", { by: -30 }],
  ["đổi thành 90 phút", { len: 90 }],
  ["còn 40 phút", { len: 40 }],
  ["chỉ 120 phút", { len: 120 }],
  // a day
  ["dời sang thứ 6", { range: { from: "2026-12-25" } }],
  ["chuyển sang tối mai", { windows: ["NIGHT"], range: { from: "2026-12-24" } }],
  ["dời sang tuần sau", { range: { from: "2026-12-28", to: "2027-01-03" } }],
  ["t3 đến t7 tuần sau", { range: { from: "2026-12-29", to: "2027-01-02" } }],
  ["between Tue and Sat next week", { range: { from: "2026-12-29", to: "2027-01-02" } }],
  ["Thu 19:00-21:00", { range: { from: "2026-12-24" }, time: 1140, len: 120 }],
  ["evening Wed or Thu", { windows: ["NIGHT"], days: ["2026-12-23", "2026-12-24"] }],
  ["dời đến thứ 2 tuần sau lúc 9h", { range: { from: "2026-12-28" }, time: 540 }],
  ["trước thứ 6", { range: { from: "2026-12-23", to: "2026-12-24" }, latest: true }],
  // a clock with no day keeps the session's day
  ["8h tối", { time: 1200 }],
  ["dời tới 3h chiều", { time: 900 }],
  ["lúc 8h", { time: 480 }],
  ["sau 17h", { after: 1020 }],
  ["2 tiếng nữa", { range: { from: "2026-12-23" }, time: 720 }],
  ["đến hết tuần sau", { range: { from: "2026-12-23", to: "2027-01-03" } }],
  ["until end of next week", { range: { from: "2026-12-23", to: "2027-01-03" } }],
  ["trong 2 tuần", { range: { from: "2026-12-23", to: "2027-01-05" } }],
  ["by Fri", { range: { from: "2026-12-23", to: "2026-12-25" }, latest: true }],
  ["cuối tuần sau", { range: { from: "2027-01-02", to: "2027-01-03" } }],
  // an end, a range and a nudge
  ["kết thúc lúc 8h tối", { end: 1200 }],
  ["6h đến 6h30", { time: 360, len: 30 }],
  ["6:00 - 6:30", { time: 360, len: 30 }],
  ["from 7pm to 9pm", { time: 1140, len: 120 }],
  ["muộn hơn", { shift: { minutes: 30 } }],
  ["sớm hơn chút", { shift: { minutes: -30 } }],
  // the rest
  ["tên là chạy bền", { title: "chạy bền" }],
  ["name study chapter 2", { title: "study chapter 2" }],
  ["ten more minutes", {}],
  ["chỉ 3 buổi", {}],
  ["hạn thứ 6", { deadline: "2026-12-25 23:59" }],
  ["gia hạn thêm 2 ngày", { deadlineDays: 2 }],
  ["nhắc trước 1 tiếng và 10 phút", { reminders: [60, 10] }],
  ["ở thư viện", { location: "thư viện" }],
  ["ghi chú họp 3h chiều", {}],
  ["hôm qua", {}],
  ["họp nhóm", {}],
  ["", {}],
])("edit line %s", (text, want) => expect(editFields({ text, ref: at, source: "typed" })).toEqual(want));
