import type { Prisma, Session } from "../generated/prisma";
import type { FixedSessionInput } from "./types";

/**
 * Inserts the session inside `tx`.
 */
export async function insertFixedSession(
  tx: Prisma.TransactionClient,
  input: FixedSessionInput,
): Promise<Session> {
  return tx.session.create({
    data: {
      type: input.type,
      source: input.source,
      title: input.title,
      note: input.note ?? null,
      location: input.location ?? null,
      upstreamLocation: input.upstreamLocation ?? null,
      reminderMinutes: input.reminderMinutes ?? [],
      durationMinutes: input.durationMinutes,
      // Fixed types are pinned in time, so they carry no EDF ordering key.
      deadline: null,
      scheduledStartTime: input.scheduledStartTime,
      externalKey: input.externalKey ?? null,
      scheduleStudyUnitId: input.scheduleStudyUnitId ?? null,
      lmsCourseId: input.lmsCourseId ?? null,
      seriesId: input.seriesId ?? null,
      userId: input.userId,
    },
  });
}
