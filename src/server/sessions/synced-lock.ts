import type { SessionSource, SessionType } from "../generated/prisma";

/** The types the portal and LMS write. */
const SYNCED_TYPES: SessionType[] = ["LECTURE", "EXAM", "ASSIGNMENT"];

/**
 * A timetable, exam or assignment written by a sync. The student may edit any
 * field. An edit sets `lastMovedAt`, which the sync skips, so the edit stays.
 * A deleted one stays deleted. The planner's assignment blocks and sessions the
 * student created are not synced.
 */
export function isSynced(row: {
  source: SessionSource;
  type: SessionType;
  planGroupId: string | null;
}): boolean {
  if (row.type === "ASSIGNMENT" && row.source === "LMS" && row.planGroupId)
    return false;
  return (
    (row.source === "LMS" || row.source === "PORTAL") &&
    SYNCED_TYPES.includes(row.type)
  );
}
