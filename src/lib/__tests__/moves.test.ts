// "tất cả sang tuần sau", "lùi 1 ngày": how far a whole series moves, and the words that move it.
import { expect, it } from "vitest";
import { movedDays, movesBy } from "@/lib/home/sittings";

const words = (rest: string) => ({ scope: "following" as const, stop: false, rest });
it.each([
	["a week that starts in 6 days", "sang tuần sau", { from: "2026-11-23", to: "2026-11-29" }, "2026-11-17", 7],
	["a week that starts in exactly 7 days", "sang tuần sau", { from: "2026-11-23", to: "2026-11-29" }, "2026-11-16", 7],
	["the week it is in", "sang tuần này", { from: "2026-11-16", to: "2026-11-22" }, "2026-11-16", 0],
	["the day it is on", "dời sang mai", { from: "2026-11-18" }, "2026-11-18", 0],
	["a day before it", "dời sang hôm nay", { from: "2026-11-17" }, "2026-11-18", -1],
	["a weekday", "sang thứ 5", { from: "2026-11-19" }, "2026-11-18", undefined],
	["no move verb", "mai", { from: "2026-11-18" }, "2026-11-17", undefined],
])("%s", (_, rest, range, first, days) => expect(movesBy(words(rest), { range }, first)).toBe(days));

it("moves every sitting ahead, a long run included", () => {
	expect(movedDays(["2026-11-18", "2026-11-19", "2026-11-21"], "2026-11-18", 1)).toMatchObject({ start: "2026-11-19", until: "2026-11-22", byday: [0, 4, 5] });
	const long = Array.from({ length: 100 }, (_, i) => new Date(Date.parse("2026-11-18") + i * 864e5).toISOString().slice(0, 10));
	expect(movedDays(long, "2026-11-18", 1)).toMatchObject({ start: "2026-11-19", until: "2027-02-26" });
	expect(movedDays(["2026-11-18"], "2026-11-19", 1)).toBeNull();
});
