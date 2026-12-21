import type { SessionType } from "@/shared";

/** Border glow level. Thresholds from `mockups/calendar-titles.html`. */
export type Urgency = "none" | "soon" | "hot";

export const URGENCY_HOT_HOURS = 6;
export const URGENCY_SOON_HOURS = 24;
export const URGENCY_EXAM_SOON_HOURS = 48;

const MS_PER_HOUR = 3.6e6;

/** `none` when done, past, or without a reference time. */
export function urgency(
  s: { type: SessionType; deadline?: string | null; start: string; done: boolean },
  now: Date,
): Urgency {
  if (s.done) return "none";
  const ref = s.type === "EXAM" ? s.start : s.type === "TASK" || s.type === "ASSIGNMENT" ? s.deadline : null;
  if (!ref) return "none";
  const hours = (Date.parse(ref) - now.getTime()) / MS_PER_HOUR;
  if (!(hours >= 0)) return "none";
  if (hours <= URGENCY_HOT_HOURS) return "hot";
  const soonHours = s.type === "EXAM" ? URGENCY_EXAM_SOON_HOURS : URGENCY_SOON_HOURS;
  return hours <= soonHours ? "soon" : "none";
}
