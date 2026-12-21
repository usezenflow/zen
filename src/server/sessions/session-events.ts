import {
  Prisma,
  SessionEventType,
  type SessionType,
} from "../generated/prisma";
import { schedulerSessionEvents } from "@/server/observability";

/**
 * `SessionEvent` payload builders (`docs/adr/0001-scheduling-and-learning.md`).
 * Pure: they return the `data` object; the caller does the `sessionEvent.create`.
 */

export interface SnapshotRow {
  scheduledStartTime: Date | null;
  durationMinutes: number;
  type: SessionType;
}

/** The `{ scheduledStartTime, durationMinutes, type }` an event row records. */
export function snapshotOf(row: SnapshotRow): Prisma.InputJsonValue {
  return {
    scheduledStartTime: row.scheduledStartTime?.toISOString() ?? null,
    durationMinutes: row.durationMinutes,
    type: row.type,
  };
}

/** Counts one written event. Call after its transaction commits. */
export function recordSessionEvent(type: SessionEventType, count = 1): void {
  schedulerSessionEvents.add(count, { type });
}

/** A user moved a session's start. */
export function moveEventData(args: {
  sessionId: string;
  userId: string;
  oldStart: Date;
  oldDurationMinutes: number;
  newStart: Date;
  newDurationMinutes: number;
}): Prisma.SessionEventUncheckedCreateInput {
  return {
    sessionId: args.sessionId,
    userId: args.userId,
    eventType: SessionEventType.MOVE,
    oldSnapshot: {
      scheduledStartTime: args.oldStart.toISOString(),
      durationMinutes: args.oldDurationMinutes,
    },
    newSnapshot: {
      scheduledStartTime: args.newStart.toISOString(),
      durationMinutes: args.newDurationMinutes,
    },
  };
}

/** The scheduler moved another session's start. */
export function systemMoveEventData(args: {
  sessionId: string;
  userId: string;
  oldStart: Date;
  newStart: Date;
  durationMinutes: number;
  type: SessionType;
}): Prisma.SessionEventUncheckedCreateInput {
  return {
    sessionId: args.sessionId,
    userId: args.userId,
    eventType: SessionEventType.SYSTEM_MOVE,
    oldSnapshot: snapshotOf({
      scheduledStartTime: args.oldStart,
      durationMinutes: args.durationMinutes,
      type: args.type,
    }),
    newSnapshot: snapshotOf({
      scheduledStartTime: args.newStart,
      durationMinutes: args.durationMinutes,
      type: args.type,
    }),
  };
}

/** A proposed start passed unmoved: the recommendation stood. */
export function keptEventData(args: {
  sessionId: string;
  userId: string;
  start: Date;
  durationMinutes: number;
  type: SessionType;
}): Prisma.SessionEventUncheckedCreateInput {
  return {
    sessionId: args.sessionId,
    userId: args.userId,
    eventType: SessionEventType.KEPT,
    newSnapshot: snapshotOf({
      scheduledStartTime: args.start,
      durationMinutes: args.durationMinutes,
      type: args.type,
    }),
  };
}

/** A placed TASK was deleted before it started. */
export function deleteEventData(args: {
  sessionId: string;
  userId: string;
  row: SnapshotRow;
}): Prisma.SessionEventUncheckedCreateInput {
  return {
    sessionId: args.sessionId,
    userId: args.userId,
    eventType: SessionEventType.DELETE,
    oldSnapshot: snapshotOf(args.row),
    newSnapshot: { deleted: true },
  };
}

/** A user marked a session done. `taught` is whether the placer learned from it. */
export function completeEventData(args: {
  sessionId: string;
  userId: string;
  row: SnapshotRow;
  taught: boolean;
}): Prisma.SessionEventUncheckedCreateInput {
  return {
    sessionId: args.sessionId,
    userId: args.userId,
    eventType: SessionEventType.COMPLETE,
    oldSnapshot: snapshotOf(args.row),
    newSnapshot: { taught: args.taught },
  };
}

/** A session's length or reminders changed outside the scheduler. */
export function editEventData(args: {
  sessionId: string;
  userId: string;
  old: { durationMinutes: number; reminderMinutes: number[] };
  next: { durationMinutes: number; reminderMinutes: number[] };
}): Prisma.SessionEventUncheckedCreateInput {
  return {
    sessionId: args.sessionId,
    userId: args.userId,
    eventType: SessionEventType.EDIT,
    oldSnapshot: args.old,
    newSnapshot: args.next,
  };
}
