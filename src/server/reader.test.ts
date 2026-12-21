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
