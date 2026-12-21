/** Job payloads of the on-device queue (zenflow `queue/types.ts`). */
import type { SessionSource } from "../generated/prisma";
import type { ConflictSessionType } from "../ingestion/sync-conflicts.service";

export interface PrepJobData {
  userId: string;
  parentSessionId?: string;
  /** An exam moved: its open sittings are planned again. */
  replan?: boolean;
  assignment?: {
    externalKey: string;
    title: string;
    note: string | null;
    location: string | null;
    deadline: string;
    lmsCourseId: number | null;
    replan?: boolean;
  };
}

/** Sync clash after a DLU/LMS write; `nowIso` is the enqueue instant. */
export interface SyncConflictJobData {
  userId: string;
  type: ConflictSessionType;
  source: SessionSource;
  sessionIds: string[];
  nowIso: string;
}
