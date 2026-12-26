/** The Prisma model types and enums the ported services import, written by hand from zenflow's `schema.prisma`. */
import { PrismaClientKnownRequestError as KnownError } from "../prisma/store";

export const Language = { VI_VN: "VI_VN", EN_US: "EN_US" } as const;
export type Language = keyof typeof Language;
export const SessionType = { TASK: "TASK", ASSIGNMENT: "ASSIGNMENT", EXAM: "EXAM", LECTURE: "LECTURE", DND: "DND", HOLIDAY: "HOLIDAY" } as const;
export type SessionType = keyof typeof SessionType;
export const SessionSource = { USER: "USER", LMS: "LMS", PORTAL: "PORTAL", AUTO: "AUTO", DEVICE: "DEVICE" } as const;
export type SessionSource = keyof typeof SessionSource;
export const SessionEventType = { MOVE: "MOVE", SYSTEM_MOVE: "SYSTEM_MOVE", KEPT: "KEPT", DELETE: "DELETE", EDIT: "EDIT", COMPLETE: "COMPLETE" } as const;
export type SessionEventType = keyof typeof SessionEventType;
export const CalendarTarget = { NONE: "NONE", DEVICE: "DEVICE" } as const;
export type CalendarTarget = keyof typeof CalendarTarget;
export const IntegrationProvider = { LMS: "LMS", PORTAL: "PORTAL" } as const;
export type IntegrationProvider = keyof typeof IntegrationProvider;

export interface User {
  id: string; name: string; email: string; timezone: string; lang: Language; onboardedAt: Date | null;
  allowNotifications: boolean; calendarTarget: CalendarTarget; defaultReminderMinutes: number; createdAt: Date; updatedAt: Date;
}
export interface LearnerState { userId: string; a: number[]; b: number[] }
export interface Session {
  id: string; title: string; note: string | null; location: string | null; durationMinutes: number;
  deadline: Date | null; notBefore: Date | null; windows: string[]; clocks: Prisma.JsonValue | null; days: string[];
  type: SessionType; source: SessionSource; deleted: boolean; scheduledStartTime: Date | null; proposedStartTime: Date | null;
  reminderMinutes: number[]; userId: string; lastMovedAt: Date | null; completedAt: Date | null; upstreamLocation: string | null;
  createdAt: Date; updatedAt: Date; prepForSessionId: string | null; externalKey: string | null; scheduleStudyUnitId: string | null;
  lmsCourseId: number | null; planGroupId: string | null; seriesId: string | null; detached: boolean;
  /** zen: the length was guessed, not said, so a tighter deadline may cut it. */
  guessed?: boolean;
  /** zen: the student deleted it, so the phone calendar sync does not bring it back. */
  dismissed?: boolean;
}
export interface SessionEvent {
  id: number; eventType: SessionEventType; oldSnapshot: Prisma.JsonValue | null; newSnapshot: Prisma.JsonValue;
  occurredAt: Date; sessionId: string | null; userId: string;
}
export interface Notification {
  id: string; sentAt: Date; readAt: Date | null; actionTakenAt: Date | null; eventName: string; title: string; content: string;
  eventEndsAt: Date | null; conflictSessionIds: string[]; planId: string | null; userId: string; sessionId: string | null;
}
export interface PortalSection { scheduleStudyUnitId: string; credits: number | null; examFormat: string | null }
export interface LmsCourse { id: string; lmsCourseId: number; fullName: string }

/* eslint-disable @typescript-eslint/no-explicit-any */
export namespace Prisma {
  export type JsonValue = string | number | boolean | null | { [k: string]: JsonValue } | JsonValue[];
  export type InputJsonValue = any;
  export type JsonArray = JsonValue[];
  export type JsonObject = { [k: string]: JsonValue };
  export type PrismaPromise<T> = Promise<T>;
  export type TransactionClient = any;
  export type SessionWhereInput = any;
  export type SessionUpdateInput = any;
  export type SessionUncheckedCreateInput = any;
  export type SessionCreateManyInput = any;
  export type SessionEventUncheckedCreateInput = any;
  export type NotificationWhereInput = any;
  export const DbNull = null;
  export const JsonNull = null;
  export const PrismaClientKnownRequestError = KnownError;
  export type PrismaClientKnownRequestError = KnownError;
  export type SessionUpdateManyMutationInput = any;
  export type InputJsonArray = any[];
}
