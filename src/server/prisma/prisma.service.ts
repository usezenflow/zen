/** The on-device database: zenflow's models over `Store`, with Prisma's client surface. */
import type { LearnerState, LmsCourse, Notification, PortalSection, Session, SessionEvent, User } from "../generated/prisma";
import { delegate, type ModelDef, type Row, Store, type Storage } from "./store";

const nulls = (...f: string[]) => Object.fromEntries(f.map((k) => [k, null]));
const rel = (model: string, local: string, foreign: string, many = false) => ({ model, local, foreign, many });

export const MODELS: Record<string, ModelDef> = {
  user: {
    key: ["id"], dates: ["onboardedAt", "createdAt", "updatedAt"], autoId: "uuid",
    defaults: () => ({ timezone: "Asia/Saigon", lang: "VI_VN", onboardedAt: null, allowNotifications: true, calendarTarget: "NONE", defaultReminderMinutes: 30 }),
    relations: { sessions: rel("session", "id", "userId", true) },
  },
  learnerState: { key: ["userId"], dates: [], defaults: () => ({ a: [], b: [] }) },
  session: {
    key: ["id"], autoId: "uuid",
    dates: ["deadline", "notBefore", "scheduledStartTime", "proposedStartTime", "lastMovedAt", "completedAt", "createdAt", "updatedAt"],
    unique: [["userId", "externalKey"]],
    defaults: () => ({
      ...nulls("note", "location", "deadline", "notBefore", "clocks", "scheduledStartTime", "proposedStartTime", "lastMovedAt", "completedAt",
        "upstreamLocation", "prepForSessionId", "externalKey", "scheduleStudyUnitId", "lmsCourseId", "planGroupId", "seriesId"),
      windows: [], days: [], type: "TASK", source: "USER", deleted: false, reminderMinutes: [], detached: false, guessed: false,
    }),
    relations: {
      prepForSession: rel("session", "prepForSessionId", "id"),
      prepSessions: rel("session", "id", "prepForSessionId", true),
      user: rel("user", "userId", "id"),
      events: rel("sessionEvent", "id", "sessionId", true),
    },
  },
  sessionEvent: { key: ["id"], autoId: "int", dates: ["occurredAt"], defaults: () => ({ oldSnapshot: null, occurredAt: new Date(), sessionId: null }) },
  notification: {
    key: ["id"], autoId: "uuid", dates: ["sentAt", "readAt", "actionTakenAt", "eventEndsAt"],
    defaults: () => ({ sentAt: new Date(), ...nulls("readAt", "actionTakenAt", "eventEndsAt", "planId", "sessionId"), conflictSessionIds: [] }),
    relations: { session: rel("session", "sessionId", "id") },
  },
  portalSection: { key: ["scheduleStudyUnitId"], dates: [], defaults: () => ({ credits: null, examFormat: null }) },
  lmsCourse: { key: ["id"], autoId: "uuid", dates: [], unique: [["lmsCourseId"]], defaults: () => ({}) },
};

export class PrismaService {
  readonly store: Store;
  readonly user; readonly learnerState; readonly session; readonly sessionEvent; readonly notification; readonly portalSection; readonly lmsCourse;

  constructor(storage: Storage) {
    this.store = new Store(MODELS, storage);
    this.user = delegate<User>(this.store, "user");
    this.learnerState = delegate<LearnerState>(this.store, "learnerState");
    this.session = delegate<Session>(this.store, "session");
    this.sessionEvent = delegate<SessionEvent>(this.store, "sessionEvent");
    this.notification = delegate<Notification>(this.store, "notification");
    this.portalSection = delegate<PortalSection>(this.store, "portalSection");
    this.lmsCourse = delegate<LmsCourse>(this.store, "lmsCourse");
  }

  /** A function runs against this client and rolls every table back when it throws; an array runs its operations in order. */
  async $transaction<T>(arg: ((tx: PrismaService) => Promise<T>) | Promise<unknown>[], _opts?: Row): Promise<T> {
    if (Array.isArray(arg)) return (await Promise.all(arg)) as T;
    const snap = this.store.snapshot();
    try { return await arg(this); } catch (e) { this.store.restore(snap); throw e; }
  }

  /** The services' Postgres-only statements (advisory locks, trigram settings) have nothing to do here. */
  async $queryRaw(..._: unknown[]): Promise<never[]> { return []; }
  async $executeRaw(..._: unknown[]): Promise<number> { return 0; }
}
