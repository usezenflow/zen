import { localMinutesOfDay } from "./time";

export interface Copy {
  title: string;
  body: string;
}

const plans = (n: number) => (n === 1 ? "plan" : "plans");

/** The 07:00 push: the day's count, and (zen) how many unfinished plans were moved. */
export function morningCopy(count: number, moved: number): Copy {
  return {
    title: count ? `${count} ${plans(count)} today` : "No plans today",
    body: moved ? `Moved ${moved} unfinished ${plans(moved)}.` : "Open your calendar.",
  };
}

const MORNING = 7 * 60;

/** Whether the 07:00 push is due at this local time: a 15 minute window. */
export function isPushDue(now: Date, timezone: string): boolean {
  const m = localMinutesOfDay(now, timezone);
  return m >= MORNING && m < MORNING + 15;
}

/** zen: a phone is not woken at 07:00 sharp, so moved plans are told at the first run from then on. */
export const isMorningOver = (now: Date, timezone: string) => localMinutesOfDay(now, timezone) >= MORNING + 15;
