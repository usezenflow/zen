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
  ["kết thúc 9:30pm", { end: 1290 }],
  ["->9:30pm", { end: 1290 }],
  ["> 21h30", { end: 1290 }],
  ["→ 9h30 tối", { end: 1290 }],
  ["=> 9pm", { end: 1260 }],
  ["đến 9:30pm", { end: 1290 }],
  ["until 9:30pm", { end: 1290 }],
  // no am or pm: the start decides which half of the day
  ["-> 9:30", { end: 570, endHalf: true }],
  ["mai -> 9:30pm", { range: { from: "2026-12-24" }, end: 1290 }],
  ["mai kết thúc 9:30pm", { range: { from: "2026-12-24" }, end: 1290 }],
  ["90 phút, -> 9:30pm", { len: 90, end: 1290 }],
  ["-> 9:30pm, ở thư viện", { end: 1290, location: "thư viện" }],
  ["-> 9h30pm", { end: 1290 }],
  ["-> 21", { end: 1260 }],
  ["-> 9pm mai", { range: { from: "2026-12-24" }, end: 1260 }],
  // a start and an end
  ["8 -> 9:30pm", { time: 1200, len: 90 }],
  ["11 -> 1pm", { time: 660, len: 120 }],
  ["8 -> 9h30 tối", { time: 1200, len: 90 }],
  ["8pm -> 9:30pm", { time: 1200, len: 90 }],
  ["19h > 21h30", { time: 1140, len: 150 }],
  ["19h -> 21", { time: 1140, len: 120 }],
  ["8pm to 9:30pm", { time: 1200, len: 90 }],
  ["8pm kết thúc 9:30pm", { time: 1200, len: 90 }],
  ["8pm, ->9:30pm", { time: 1200, len: 90 }],
  // a clock alone is the start
  ["10pm", { time: 1320 }],
  ["22h", { time: 1320 }],
  ["tối 8h", { time: 1200 }],
  // an arrow to anything but a clock is no end
  ["-> t6", { range: { from: "2026-12-25" } }],
  ["> 30 phút", { len: 30 }],
  ["tên là A -> 9h", { title: "A -> 9h" }],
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
  // a bare day is the nearest one of that number
  ["hạn 26", { deadline: "2026-12-26 23:59" }],
  ["deadline 20", { deadline: "2027-01-20 23:59" }],
  ["hạn 26 17h", { deadline: "2026-12-26 17:00" }],
  ["dời hạn sang 26", { deadline: "2026-12-26 23:59" }],
  ["hạn 5h", {}],
  ["hạn 30 phút", {}],
  // a move and a deadline in one line
  ["chiều mai, hạn hết ngày mai", { windows: ["AFTERNOON"], range: { from: "2026-12-24" }, deadline: "2026-12-24 23:59" }],
  ["hạn 26, chiều mai", { windows: ["AFTERNOON"], range: { from: "2026-12-24" }, deadline: "2026-12-26 23:59" }],
  ["mai 3h chiều hạn 26", { range: { from: "2026-12-24" }, time: 900, deadline: "2026-12-26 23:59" }],
  // any number of edits in one line
  ["chiều mai, hạn 26, 90 phút, ở thư viện, nhắc trước 1 tiếng và 10 phút", { windows: ["AFTERNOON"], range: { from: "2026-12-24" }, deadline: "2026-12-26 23:59", len: 90, location: "thư viện", reminders: [60, 10] }],
  ["tên là chạy bền, 45 phút và ở công viên", { title: "chạy bền", len: 45, location: "công viên" }],
  ["đổi tên thành ôn thi, 3h chiều mai", { title: "ôn thi", range: { from: "2026-12-24" }, time: 900 }],
  ["thêm 15 phút, lùi 30 phút", { by: 15, shift: { minutes: 30 } }],
  ["mai, muộn hơn", { range: { from: "2026-12-24" }, shift: { minutes: 30 } }],
  ["chiều mai, 3h, 90 phút", { range: { from: "2026-12-24" }, time: 900, len: 90 }],
  ["hạn 26, 17h", { deadline: "2026-12-26 17:00" }],
  ["hạn 26, 17h, 90 phút", { deadline: "2026-12-26 17:00", len: 90 }],
  // one phrase, however many commas
  ["tên là toán, lý, hóa", { title: "toán, lý, hóa" }],
  ["t6 hoặc t7", { days: ["2026-12-25", "2026-12-26"] }],
  ["1,5 tiếng", { len: 90 }],
  // short forms
  ["t246", { days: ["2026-12-23", "2026-12-25", "2026-12-28"] }],
  ["19h-21", { time: 1140, len: 120 }],
  ["90'", { len: 90 }],
  ["+30", { by: 30 }],
  ["nhắc 15", { reminders: [15] }],
  ["26", { range: { from: "2026-12-26" } }],
  ["dời 26", { range: { from: "2026-12-26" } }],
  // two readings: left alone
  ["dời 30", {}],
  ["gia hạn thêm 2 ngày", { deadlineDays: 2 }],
  ["nhắc trước 1 tiếng và 10 phút", { reminders: [60, 10] }],
  ["ở thư viện", { location: "thư viện" }],
  ["ghi chú họp 3h chiều", {}],
  ["hôm qua", {}],
  ["họp nhóm", {}],
  ["", {}],
])("edit line %s", (text, want) => expect(editFields({ text, ref: at, source: "typed" })).toEqual(want));
