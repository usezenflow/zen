// "thêm 1 buổi tối nay" on an item adds a session; it never moves the item. Any wording, with any day, time or length.
import { expect, it, vi } from "vitest";

vi.mock("@/zen/lib/store", () => import("../../test/mocks/store"));

import { laterSittings } from "@/zen/lib/nlu/reader/sittings";
import { editFields, refOf } from "./reader";

const ref = refOf(Date.UTC(2026, 11, 23, 3)); // Wednesday 10:00 in Vietnam
const read = (text: string) => editFields({ text, ref, source: "typed" });
const TONIGHT = { windows: ["NIGHT"], range: { from: "2026-12-23" } };
const TOMORROW_AM = { windows: ["MORNING"], range: { from: "2026-12-24" } };
const NEXT_WEEK = { range: { from: "2026-12-28", to: "2027-01-03" } };

it.each([
  "Them 1 buoi toi nay", "Thêm 1 buổi tối nay", "thêm một buổi tối nay nhé", "THÊM 1 BUỔI TỐI NAY", "+1 buổi tối nay", "+ 1 buoi toi nay", "+1b tối nay",
  "tối nay thêm 1 buổi", "toi nay them 1 buoi nua", "tối nay, thêm 1 buổi", "thêm 1 buổi, tối nay", "thêm 1 buổi nữa vào tối nay", "thêm 1 buổi học tối nay", "cho mình thêm 1 buổi tối nay",
  "học thêm 1 buổi tối nay", "tạo thêm 1 buổi vào tối nay đi", "xếp 1 buổi tối nay", "1 buổi nữa tối nay", "1 buổi tối nay", "tăng thêm 1 buổi tối nay",
  "add 1 session tonight", "add a session tonight", "one more session tonight", "another session tonight", "+1 session tonight", "tonight add 1 more session", "please add an extra session tonight",
])("%s adds one session tonight", (text) => expect(read(text)).toEqual({ sittings: [{ n: 1, ...TONIGHT }] }));

it.each<[string, object]>([
  // no count: one, or one on each day named
  ["thêm buổi tối nay", { sittings: [TONIGHT] }],
  ["thêm tối nay", { sittings: [TONIGHT] }],
  ["+ tối nay", { sittings: [TONIGHT] }],
  ["thêm buổi t6 và t7", { sittings: [{ days: ["2026-12-25", "2026-12-26"] }] }],
  ["thêm buổi t3 t5 tuần sau", { sittings: [{ days: ["2026-12-29", "2026-12-31"] }] }],
  // no day: the sheet picks
  ["thêm 2 buổi", { sittings: [{ n: 2 }] }],
  ["thêm hai buổi nữa", { sittings: [{ n: 2 }] }],
  ["+3 buổi", { sittings: [{ n: 3 }] }],
  ["add 2 more sessions", { sittings: [{ n: 2 }] }],
  ["thêm vài buổi", { sittings: [{ n: 2 }] }],
  // with a day, a time, a length, a place
  ["thêm 2 buổi tối tuần sau", { sittings: [{ n: 2, windows: ["NIGHT"], ...NEXT_WEEK }] }],
  ["tuần sau thêm 3 buổi, mỗi buổi 45 phút", { sittings: [{ n: 3, len: 45, ...NEXT_WEEK }] }],
  ["thêm 1 buổi 90 phút chiều mai", { sittings: [{ n: 1, len: 90, windows: ["AFTERNOON"], range: { from: "2026-12-24" } }] }],
  ["thêm 1 buổi 8h tối mai ở thư viện", { sittings: [{ n: 1, time: 1200, range: { from: "2026-12-24" }, location: "thư viện" }] }],
  ["thêm 1 buổi mai 19h-21h", { sittings: [{ n: 1, time: 1140, len: 120, range: { from: "2026-12-24" } }] }],
  ["thêm 2 buổi 45 phút", { sittings: [{ n: 2, len: 45 }] }],
  ["thêm 2 buổi cuối tuần", { sittings: [{ n: 2, range: { from: "2026-12-26", to: "2026-12-27" } }] }],
  ["thêm 1 buổi sau 17h mai", { sittings: [{ n: 1, after: 1020, range: { from: "2026-12-24" } }] }],
  ["thêm 2 buổi trước t6", { sittings: [{ n: 2, range: { from: "2026-12-23", to: "2026-12-24" }, latest: true }] }],
  ["add 2 sessions next week, 45 min each", { sittings: [{ n: 2, len: 45, ...NEXT_WEEK }] }],
  // one on every day
  ["mỗi tối thêm 1 buổi đến t6", { sittings: [{ n: 1, daily: true, windows: ["NIGHT"], range: { from: "2026-12-23", to: "2026-12-25" } }] }],
  ["thêm mỗi ngày 1 buổi tuần sau", { sittings: [{ n: 1, daily: true, ...NEXT_WEEK }] }],
  // several in one line
  ["thêm 1 buổi tối nay và 1 buổi sáng mai", { sittings: [{ n: 1, ...TONIGHT }, { n: 1, ...TOMORROW_AM }] }],
  ["thêm 2 buổi tối nay và sáng mai", { sittings: [{ n: 1, ...TONIGHT }, { n: 1, ...TOMORROW_AM }] }],
  ["thêm 1 buổi tối nay, sáng mai", { sittings: [{ n: 1, ...TONIGHT }, { n: 1, ...TOMORROW_AM }] }],
  ["bớt 1 buổi t6, thêm 1 buổi tối nay", { sittings: [{ n: 1, drop: true, range: { from: "2026-12-25" } }, { n: 1, ...TONIGHT }] }],
  ["-1 buổi t6 +1 buổi tối nay", { sittings: [{ n: 1, drop: true, range: { from: "2026-12-25" } }, { n: 1, ...TONIGHT }] }],
  ["thêm 2 buổi 8h và 14h mai", { sittings: [{ n: 1, time: 480, range: { from: "2026-12-24" } }, { n: 1, time: 840, range: { from: "2026-12-24" } }] }],
  // beside a change to the item itself
  ["90 phút, thêm 1 buổi tối nay", { len: 90, sittings: [{ n: 1, ...TONIGHT }] }],
  ["thêm 1 buổi tối nay, dời buổi này sang mai", { range: { from: "2026-12-24" }, sittings: [{ n: 1, ...TONIGHT }] }],
  ["bớt 1 buổi rồi thêm 1 buổi mai", { sittings: [{ n: 1, drop: true }, { n: 1, range: { from: "2026-12-24" } }] }],
  ["+1 t6, -1 t7", { sittings: [{ n: 1, range: { from: "2026-12-25" } }, { n: 1, drop: true, range: { from: "2026-12-26" } }] }],
  ["bớt 1 buổi, thêm 15 phút", { by: 15, sittings: [{ n: 1, drop: true }] }],
  ["thêm tối nay 45 phút", { sittings: [{ len: 45, ...TONIGHT }] }],
  ["add 1 session tomorrow at 7pm for 45 minutes", { sittings: [{ n: 1, len: 45, time: 1140, range: { from: "2026-12-24" } }] }],
  ["thêm 3 buổi trong tuần này", { sittings: [{ n: 3, range: { from: "2026-12-23", to: "2026-12-27" } }] }],
  ["thêm 2 buổi vào cuối tuần này", { sittings: [{ n: 2, range: { from: "2026-12-26", to: "2026-12-27" } }] }],
  // taking away
  ["bot 1 buoi toi nay", { sittings: [{ n: 1, drop: true, ...TONIGHT }] }],
  ["xoá 2 buổi cuối", { sittings: [{ n: 2, drop: true }] }],
  ["bớt 1 buổi", { sittings: [{ n: 1, drop: true }] }],
  ["-2 buổi", { sittings: [{ n: 2, drop: true }] }],
  ["- 2 buoi", { sittings: [{ n: 2, drop: true }] }],
  ["giảm đi 2 buổi", { sittings: [{ n: 2, drop: true }] }],
  ["cut 2 sessions", { sittings: [{ n: 2, drop: true }] }],
  ["bỏ buổi tối nay", { sittings: [{ drop: true, ...TONIGHT }] }],
  ["bo buoi toi nay", { sittings: [{ drop: true, ...TONIGHT }] }],
  ["tối nay nghỉ 1 buổi", { sittings: [{ n: 1, drop: true, ...TONIGHT }] }],
  ["xoá các buổi tuần sau", { sittings: [{ drop: true, ...NEXT_WEEK }] }],
  ["cancel the session tonight", { sittings: [{ drop: true, ...TONIGHT }] }],
  ["bỏ buổi này", { sittings: [{ drop: true, here: true }] }],
])("%s adds or drops just what it says", (text, want) => expect(read(text)).toEqual(want));

it.each<[string, object]>([
  ["chỉ 3 buổi", {}],
  ["chuyển sang buổi tối", { windows: ["NIGHT"] }],
  ["chia 3 buổi", {}],
  ["thêm 2 buổi mỗi tuần", {}],
  ["dời 1 buổi sang t6", { range: { from: "2026-12-25" } }],
  ["buổi tối", { windows: ["NIGHT"] }],
  ["dời sang tối nay", TONIGHT],
  ["dời buổi này sang tối nay", TONIGHT],
  ["thêm 15 phút", { by: 15 }],
  ["+30", { by: 30 }],
  ["tên là chạy bộ buổi sáng", { title: "chạy bộ buổi sáng" }],
  ["thêm 1 buổi, lùi 30 phút", { shift: { minutes: 30 }, sittings: [{ n: 1 }] }],
  ["chạy bộ buổi sáng", { windows: ["MORNING"] }],
  ["", {}],
  ["thêm 1 buổi xyz", {}],
  ["thêm 1 buổi tối nay, học lý", {}],
])("%s is no more than it says", (text, want) => expect(read(text)).toEqual(want));

it.each<[string, [string, string] | undefined]>([
  ["viết luận sáng mai, thêm 1 buổi tối nay", ["viết luận sáng mai", "thêm 1 buổi tối nay"]],
  ["viết luận 6 tiếng hạn t6 và thêm 2 buổi cuối tuần", ["viết luận 6 tiếng hạn t6", "thêm 2 buổi cuối tuần"]],
  ["học thêm 2 buổi tuần sau", undefined],
  ["ôn thi, 3 buổi tuần sau", undefined],
  ["thêm 1 buổi tối nay, dời sang mai", undefined],
])("a new task's line: %s", (text, want) => expect(laterSittings(text)).toEqual(want));
