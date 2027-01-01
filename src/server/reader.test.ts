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
  ["ghi chú họp 3h chiều", { note: "<p>họp 3h chiều</p>" }],
  ["hôm qua", {}],
  ["họp nhóm", {}],
  ["", {}],
])("edit line %s", (text, want) => expect(editFields({ text, ref: at, source: "typed" })).toEqual(want));

// The brief's edit lines, read from Tue 17/11/2026 10:00: "t5" is Thu 19/11.
const tue = refOf(Date.UTC(2026, 10, 17, 3));
const TODAY = "2026-11-17", TOMORROW = "2026-11-18", THU = "2026-11-19";
it.each<[string, object]>([
  // a clock of three or four digits, and a length that looks like one
  ["930", { time: 570 }],
  ["1930", { time: 1170 }],
  ["0730", { time: 450 }],
  ["90", { len: 90 }],
  ["45", { len: 45 }],
  ["120", { len: 120 }],
  ["100", { len: 100 }],
  ["150", { len: 150 }],
  ["180", { len: 180 }],
  ["200", { len: 200 }],
  ["240", { len: 240 }],
  // a comparison is a change of length
  ["ngắn hơn 15p", { by: -15 }],
  ["ngắn hơn 15 phút", { by: -15 }],
  ["shorter by 15 min", { by: -15 }],
  ["dài hơn 15p", { by: 15 }],
  ["longer by 15 min", { by: 15 }],
  ["dài hơn", { by: 30 }],
  ["lâu hơn", { by: 30 }],
  ["longer", { by: 30 }],
  ["ngắn hơn", { by: -30 }],
  ["shorter", { by: -30 }],
  // "in 2 hours" is a clock two hours on, not a length
  ["in 2 hours", { range: { from: TODAY }, time: 720 }],
  ["2 tiếng nữa", { range: { from: TODAY }, time: 720 }],
  // clearing parts of the day and the deadline
  ["bỏ tối", { windows: [] }],
  ["bỏ buổi tối", { windows: [] }],
  ["không buổi tối", { windows: [] }],
  ["no evening", { windows: [] }],
  ["bỏ hạn", { deadline: "" }],
  ["xóa hạn", { deadline: "" }],
  ["không hạn", { deadline: "" }],
  ["no deadline", { deadline: "" }],
  ["remove deadline", { deadline: "" }],
  // a rename, but only when the words after it name no field
  ["đổi thành ôn lý", { title: "ôn lý" }],
  ["sửa thành ôn lý", { title: "ôn lý" }],
  ["đổi tên thành ôn lý", { title: "ôn lý" }],
  ["rename to physics", { title: "physics" }],
  ["đổi thành 8h", { time: 480 }],
  ["đổi thành tối", { windows: ["NIGHT"] }],
  ["đổi thành t6", { range: { from: "2026-11-20" } }],
  ["đổi thành 90 phút", { len: 90 }],
  // a clock beside words that name another task is not a move
  ["học lý 8h tối", {}],
  ["họp 8h tối", {}],
  ["lúc 8h tối", { time: 1200 }],
  ["dời sang 8h tối", { time: 1200 }],
  ["8h tối ở B1", { time: 1200, location: "B1" }],
  ["bắt đầu 10h", { time: 600 }],
  ["bắt đầu lúc 10h", { time: 600 }],
  ["thôi 10h", { time: 600 }],
  ["khoan, 10h", { time: 600 }],
  ["à không, 10h", { time: 600 }],
  // two days each with its own clock
  ["t2 19h, t4 20h", {}],
  // a move from one weekday to another lands on the second
  ["đổi t4 thành t5", { range: { from: THU } }],
  ["đổi t4 sang t5", { range: { from: THU } }],
  ["chuyển t4 sang t5", { range: { from: THU } }],
  ["dời thứ 4 sang thứ 5", { range: { from: THU } }],
  ["move wed to thu", { range: { from: THU } }],
  // "sang" is a move here, not "sáng": no part of the day
  ["chuyển sang t3 t5", { days: [TODAY, THU] }],
  ["dời sang mai", { range: { from: TOMORROW } }],
  ["tất cả dời sang mai", { range: { from: TOMORROW } }],
  ["chuyển sang tuần sau", { range: { from: "2026-11-23", to: "2026-11-29" } }],
  // parts of the day
  ["sáng sớm", { windows: ["EARLY_MORNING"] }],
  ["tối nay", { range: { from: TODAY }, windows: ["NIGHT"] }],
  ["tonight", { range: { from: TODAY }, windows: ["NIGHT"] }],
  ["chiều mai", { range: { from: TOMORROW }, windows: ["AFTERNOON"] }],
  ["trưa mai", { range: { from: TOMORROW }, windows: ["NOON"] }],
  ["noon tomorrow", { range: { from: TOMORROW }, windows: ["NOON"] }],
  ["tomorrow morning", { range: { from: TOMORROW }, windows: ["MORNING"] }],
  ["noon", { windows: ["NOON"] }],
  ["sau 17h", { after: 1020 }],
  ["trước 9h", { before: 540 }],
  // a skip never moves the item to that day
  ["nghỉ tết", {}],
  ["nghỉ hôm nay", {}],
  ["skip dec 25", {}],
  ["nghỉ 25/12", {}],
  // up to a day: a range from today, not one day
  ["until dec 5", { range: { from: TODAY, to: "2026-12-05" } }],
  ["đến 25/12", { range: { from: TODAY, to: "2026-12-25" } }],
  ["until december 20", { range: { from: TODAY, to: "2026-12-20" } }],
  // a move by words only
  ["move to friday", { range: { from: "2026-11-20" } }],
  ["make it 1 hour", { len: 60 }],
  ["push 30 min", { shift: { minutes: 30 } }],
  ["change to 7pm", { time: 1140 }],
  ["switch to tomorrow", { range: { from: TOMORROW } }],
  // urgency and cancelling are not edits
  ["khẩn cấp", {}],
  ["quan trọng", {}],
  ["urgent", {}],
  ["hủy", {}],
  ["cancel this one", {}],
  // where, as a whole line
  ["ở nhà", { location: "nhà" }],
  ["ở trường", { location: "trường" }],
  ["at home", { location: "home" }],
  ["online", { location: "online" }],
  ["qua zoom", { location: "zoom" }],
  ["ở B1", { location: "B1" }],
  // a move verb with nothing after it is no edit
  ["chuyển sang", {}],
  // "sang" is "to" before a week or "mốt", not "sáng"
  ["sang tuần sau", { range: { from: "2026-11-23", to: "2026-11-29" } }],
  ["sang mốt", { range: { from: "2026-11-19" } }],
])("tue edit line %s", (text, want) => expect(editFields({ text, ref: tue, source: "typed" })).toEqual(want));

it.each<[string, object]>([
  ["ghi chú mang laptop", { note: "<p>mang laptop</p>" }],
  ["note: mang laptop", { note: "<p>mang laptop</p>" }],
  ["note bring laptop", { note: "<p>bring laptop</p>" }],
  ["thêm ghi chú mang laptop", { note: "<p>mang laptop</p>" }],
  ["ghi chú mang laptop, 8h tối", { note: "<p>mang laptop, 8h tối</p>" }],
  ["Ghi chú Mang Laptop", { note: "<p>Mang Laptop</p>" }],
  ["ghi chú a<b & c", { note: "<p>a&lt;b &amp; c</p>" }],
  ["xóa ghi chú", { note: "" }],
  ["bỏ ghi chú", { note: "" }],
])("note line %s", (text, want) => expect(editFields({ text, ref: tue, source: "typed" })).toEqual(want));

it("a note is appended after the current note with thêm ghi chú and replaces it otherwise", () => {
  const note = "<p>cũ</p>";
  expect(editFields({ text: "thêm ghi chú mang laptop", note, ref: tue, source: "typed" })).toEqual({ note: "<p>cũ</p><p>mang laptop</p>" });
  expect(editFields({ text: "ghi chú mang laptop", note, ref: tue, source: "typed" })).toEqual({ note: "<p>mang laptop</p>" });
});

it("the edit route reads a non-string text as empty and a malformed ref as now", async () => {
  const s = await Server.open(memoryStorage(), [readerRoutes]);
  const edit = async (body: object) => (await s.handle({ method: "POST", path: "/api/v1/nlu/edit", body })).data as { data: object };
  expect(await edit({ text: { x: 1 }, source: "typed" })).toMatchObject({ data: {} });
  expect(await edit({ text: "lùi 30 phút", source: "typed", ref: "bad" })).toMatchObject({ data: { shift: { minutes: 30 } } });
  expect(await edit({ text: 42, source: "typed", ref: { y: "x" } })).toMatchObject({ data: {} });
});

it.each([
  ["đổi sang 30/2", {}],
  ["hạn 31/11", {}],
  ["đổi sang 1/12 0h30", { range: { from: "2026-12-01" }, time: 30 }],
  ["sau 30p", { shift: { minutes: 30 } }],
  ["1h30 sau", { shift: { minutes: 90 } }],
  ["sau 20h", { after: 1200 }],
  ["2 tuần nữa", { range: { from: "2026-12-01" } }],
])("a saved item's line: %s", (text, fields) => {
  expect(editFields({ text, ref: refOf(Date.UTC(2026, 10, 17, 3)), source: "typed" })).toEqual(fields);
});

it.each(["'", "’", "′"])("%s in an edit line is minutes", (q) => {
  const read = (text: string) => editFields({ text, ref: refOf(Date.UTC(2026, 10, 17, 3)), source: "typed" });
  expect(read(`5${q}`)).toEqual({ len: 5 });
  expect(read(`thêm 15${q}`)).toEqual({ by: 15 });
  expect(read(`lùi 30${q}`)).toEqual({ shift: { minutes: 30 } });
  expect(read(`nhắc trước 1 tiếng và 10${q}`)).toEqual({ reminders: [60, 10] });
  expect(read(`8h 45${q}`)).toEqual({ time: 480, len: 45 });
});

it.each(["trong tuần", "trong tuần này", "tuần này", "trong tuan", "this week"])("%s on an item is the days left of the week, never its Sunday", (text) => {
  const fields = (text: string) => editFields({ text, ref: refOf(Date.UTC(2026, 11, 31, 17, 10)), source: "typed" }); // Friday 1/1/2027, 00:10
  const range = { from: "2027-01-01", to: "2027-01-03" };
  expect(fields(text)).toEqual({ range });
  expect(fields(`${text} sáng hoặc tối`)).toEqual({ range, windows: ["MORNING", "NIGHT"] });
  expect(fields(`${text} 3 buổi sáng hoặc tối`)).toEqual({ sittings: [{ n: 3, range, windows: ["MORNING", "NIGHT"] }] });
});
