import { expect, it, vi } from "vitest";

vi.mock("@/zen/lib/store", () => import("../../../test/mocks/store"));

import type { ReaderItem } from "@/shared";
import { editItem, wordsOf } from "@/lib/capture/edit-item";
import { editFields } from "@/server/reader";

const now = new Date(2026, 11, 23, 19, 4); // Wednesday
const ref = { y: 2026, m: 12, d: 23, h: 19, mi: 4 };
const base = { note: null, confidence: 1, inferred: [], flags: [], alternatives: [], evidence: "", checked: true };
const run = { ...base, type: "DND", title: "Chạy bộ", startsAt: "2026-12-24 18:00", durationMinutes: 30, rrule: "FREQ=DAILY" } as ReaderItem;
const essay = { ...base, type: "ASSIGNMENT", title: "Làm đồ án", deadline: "2027-01-06 23:59", durationMinutes: 360, inferred: ["deadline"] } as ReaderItem;
const daily = Array.from({ length: 120 }, (_, i) => new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10));

function say(text: string, item: ReaderItem, days: string[]) {
	const { words, days: picked } = wordsOf(text, item, days, now);
	const said = words.rest ? editFields({ text: words.rest, source: "typed", ref }) : {};
	return editItem(item, words, picked ? { ...said, days: picked } : said, days, now);
}

it.each<[string, Partial<ReaderItem>]>([
	["chỉ lặp lại 2 tuần thôi", { rrule: "FREQ=DAILY;UNTIL=20270106T235959", startsAt: "2026-12-24 18:00" }],
	["đến cuối tuần sau", { rrule: "FREQ=DAILY;UNTIL=20270103T235959" }],
	["by Fri", { rrule: "FREQ=DAILY;UNTIL=20261225T235959" }],
	["chỉ 3 buổi", { rrule: "FREQ=DAILY;COUNT=3" }],
	["t2 t4 t6", { rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR", startsAt: "2026-12-25 18:00" }],
	["trừ chủ nhật", { rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA" }],
	["nghỉ 25/12", { rrule: "FREQ=DAILY;EXDATE=20261225" }],
	["cuối tuần", { rrule: "FREQ=WEEKLY;BYDAY=SA,SU", startsAt: "2026-12-26 18:00" }],
	["bắt đầu từ thứ 2 tuần sau", { startsAt: "2026-12-28 18:00", rrule: "FREQ=DAILY" }],
	["6h sáng", { startsAt: "2026-12-24 06:00", rrule: "FREQ=DAILY" }],
	["sáng", { startsAt: "2026-12-24 06:00" }],
	["6h sáng trong 2 tuần, 45 phút", { startsAt: "2026-12-24 06:00", durationMinutes: 45, rrule: "FREQ=DAILY;UNTIL=20270106T235959" }],
	["kết thúc lúc 7h tối", { startsAt: "2026-12-24 18:00", durationMinutes: 60 }],
	["-> 7:30", { startsAt: "2026-12-24 18:00", durationMinutes: 90 }],
	["> 17h", { startsAt: "2026-12-24 16:30", durationMinutes: 30 }],
	["8pm -> 9:30pm", { startsAt: "2026-12-24 20:00", durationMinutes: 90 }],
	["10pm", { startsAt: "2026-12-24 22:00", durationMinutes: 30 }],
	["muộn hơn", { startsAt: "2026-12-24 18:30" }],
	["ở công viên", { location: "công viên" }],
	["tên là chạy bền", { title: "Chạy bền" }],
	["dừng", { rrule: "FREQ=DAILY;COUNT=1" }],
])("a repeat: %s", (text, want) => expect(say(text, run, daily)).toMatchObject(want));

it.each<[string, Partial<ReaderItem>]>([
	["đến cuối tuần sau", { deadline: "2027-01-03 23:59" }],
	["cuối tuần sau", { notBefore: "2027-01-02 00:00", deadline: "2027-01-03 23:59" }],
	["trong 2 tuần", { deadline: "2027-01-05 23:59" }],
	["trước t6", { deadline: "2026-12-24 23:59" }],
	["chiều mai, hạn 26", { windows: ["AFTERNOON"], days: ["2026-12-24"], deadline: "2026-12-26 23:59" }],
	["tối", { windows: ["NIGHT"] }],
	["90 phút", { durationMinutes: 90 }],
	["chỉ 3 buổi", { durationMinutes: 360, sittingMinutes: 120 }],
	["T7 9:00-11:00", { startsAt: "2026-12-26 09:00", durationMinutes: 120, deadline: undefined }],
	["t2 t4 t6", { days: ["2026-12-23", "2026-12-25", "2026-12-28"] }],
	["mỗi ngày trong 1 tuần", { rrule: "FREQ=DAILY;UNTIL=20261229T235959", deadline: undefined }],
	["ở thư viện", { location: "thư viện" }],
])("a one-off: %s", (text, want) => expect(say(text, essay, ["2026-12-24"])).toMatchObject(want));

it("a clock with no day is today while it is ahead, else tomorrow, never before the day the task may start", () => {
	const task = { ...essay, type: "TASK", deadline: undefined } as ReaderItem;
	expect(say("20h", task, ["2026-12-24"])?.startsAt).toBe("2026-12-23 20:00");
	expect(say("9h sáng", task, ["2026-12-24"])?.startsAt).toBe("2026-12-24 09:00");
	expect(say("20h", { ...task, notBefore: "2026-12-28 00:00" }, ["2026-12-28"])?.startsAt).toBe("2026-12-28 20:00");
});

it("a deadline the old part of the day set opens to the day's end; one that was said stays", () => {
	const morning = { ...essay, deadline: "2026-12-24 11:00", windows: ["MORNING"] } as ReaderItem;
	expect(say("tối", morning, ["2026-12-24"])?.deadline).toBe("2026-12-24 23:59");
	expect(say("tối", { ...morning, inferred: [] }, ["2026-12-24"])?.deadline).toBe("2026-12-24 11:00");
});

it("a nudge past midnight takes the day with it", () => {
	const at = (startsAt: string) => ({ ...run, startsAt }) as ReaderItem;
	expect(say("muộn hơn", at("2026-12-24 23:45"), daily)?.startsAt).toBe("2026-12-25 00:15");
	expect(say("sớm hơn", at("2026-12-25 00:10"), daily)?.startsAt).toBe("2026-12-24 23:40");
});

it("a count on a guessed length is that many sittings of it, as one typed whole; a said length is shared out", () => {
	const guess = { ...essay, durationMinutes: 60, inferred: ["durationMinutes", "deadline"] } as ReaderItem;
	expect(say("3 buổi", guess, ["2026-12-24"])).toMatchObject({ sittingMinutes: 90, durationMinutes: 270, inferred: ["deadline"] });
	// a guess already cut in sittings keeps their length
	expect(say("3 buổi", { ...guess, durationMinutes: 180, sittingMinutes: 90 }, ["2026-12-24"])).toMatchObject({ sittingMinutes: 90, durationMinutes: 270 });
	expect(say("3 buổi", { ...guess, durationMinutes: 180, inferred: [] }, ["2026-12-24"])).toMatchObject({ sittingMinutes: 60, durationMinutes: 180 });
});

it("sittings stay between 30 minutes and 4 hours", () => {
	expect(say("chỉ 3 buổi", { ...essay, durationMinutes: 60 }, ["2026-12-24"])?.sittingMinutes).toBe(30);
	expect(say("chỉ 2 buổi", { ...essay, durationMinutes: 900 }, ["2026-12-24"])?.sittingMinutes).toBe(240);
});

it.each(["ừm", "họp nhóm", "chỉ"])("%s changes nothing", (text) => expect(say(text, run, daily)).toBeNull());
