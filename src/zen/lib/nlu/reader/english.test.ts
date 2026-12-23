import { expect, it } from "vitest";
import { read } from "./reader";

const ref = { y: 2026, m: 12, d: 23, h: 10, mi: 0 }; // Wednesday
const first = (text: string) => read(text, { ref, source: "typed" }).items[0];

it.each([
  ["study calculus tomorrow 2-4pm", "2026-12-24 14:00", 120],
  ["study calculus tomorrow from 2 to 4pm", "2026-12-24 14:00", 120],
  ["meeting friday 9-11am", "2026-12-25 09:00", 120],
  ["meeting friday 11-1pm", "2026-12-25 11:00", 120],
])("%s is a clock range, not a date", (text, startsAt, durationMinutes) => {
  expect(first(text)).toMatchObject({ startsAt, durationMinutes });
  expect(first(text).title).not.toMatch(/from|\d/);
});

it("reads Jan as January, not hạn", () => {
  expect(first("essay due jan 5").deadline).toBe("2027-01-05 23:59");
  expect(first("meeting jan 5 at 9am")).toMatchObject({ title: "Meeting", startsAt: "2027-01-05 09:00" });
});

it("keeps a person called Nam out of next year", () => {
  const it0 = first("gặp thầy Nam sau giờ học thứ 5");
  expect(it0.title).toContain("Nam");
  expect(it0.deadline?.slice(0, 10)).toBe("2026-12-24");
});
