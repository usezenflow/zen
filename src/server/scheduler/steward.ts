import { localMinutesOfDay } from "./time";

export interface Copy {
  title: string;
  body: string;
}

/** The 07:00 push: the day's count. */
export function morningCopy(count: number): Copy {
  return {
    title: `${count} ${count === 1 ? "plan" : "plans"} today`,
    body: "Open your calendar.",
  };
}

/** Whether the 07:00 push is due at this local time: a 15 minute window. */
export function isPushDue(now: Date, timezone: string): boolean {
  const m = localMinutesOfDay(now, timezone);
  return m >= 420 && m < 435;
}
