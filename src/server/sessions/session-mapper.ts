import type {
  Clock,
  Session as SharedSession,
  SessionWindow,
} from "@/shared";
import type { SessionRow } from "./types";

/** A scheduled flexible session that ends after its deadline. */
export function isLate(row: SessionRow): boolean {
  return (
    row.deadline !== null &&
    row.scheduledStartTime !== null &&
    row.scheduledStartTime.getTime() + row.durationMinutes * 60_000 >
      row.deadline.getTime()
  );
}

/** `lms:<Moodle course id>` for an LMS item, `portal:<ScheduleStudyUnitID>` for a portal meeting or exam, else null. */
export function courseKeyOf(row: {
  lmsCourseId: number | null;
  scheduleStudyUnitId: string | null;
}): string | null {
  if (row.lmsCourseId !== null) return `lms:${row.lmsCourseId}`;
  if (row.scheduleStudyUnitId) return `portal:${row.scheduleStudyUnitId}`;
  return null;
}

/** A Prisma `Session` row as the `@zenflow/shared` API shape (dates as ISO). */
export function toSessionDto(row: SessionRow): SharedSession {
  const iso = (d: Date | null) => d?.toISOString() ?? null;
  return {
    id: row.id,
    title: row.title,
    note: row.note,
    location: row.location,
    durationMinutes: row.durationMinutes,
    deadline: iso(row.deadline),
    type: row.type,
    source: row.source,
    prepForSessionId: row.prepForSessionId,
    scheduledStartTime: iso(row.scheduledStartTime),
    reminderMinutes: row.reminderMinutes,
    timetableGroupId: row.scheduleStudyUnitId,
    planGroupId: row.planGroupId,
    seriesId: row.seriesId,
    courseKey: courseKeyOf(row),
    late: isLate(row),
    notBefore: iso(row.notBefore),
    windows: row.windows as SessionWindow[],
    clocks: (row.clocks as Clock[] | null) ?? null,
    days: row.days,
    completedAt: iso(row.completedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
