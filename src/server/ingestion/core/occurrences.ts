import type { CalendarMonth, ResolvedSemester } from "./types";

/**
 * Coverage scope keys for the occurrence cache. Pure: no I/O, no clock.
 */

export function weekScope(
  term: Pick<ResolvedSemester, "academicYear" | "semester">,
  mondayStr: string,
): string {
  return `week:${term.academicYear}:${term.semester}:${mondayStr}`;
}

export function examScope(
  term: Pick<ResolvedSemester, "academicYear" | "semester">,
): string {
  return `exam:${term.academicYear}:${term.semester}`;
}

export function monthScope(month: CalendarMonth): string {
  return `${month.year}-${String(month.month).padStart(2, "0")}`;
}
