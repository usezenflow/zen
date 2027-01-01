/** zenflow's backend, on the phone. The app's axios client keeps calling the same routes; `handle` answers them from the
 *  ported services over the on-device store, one request at a time. There is one local user and no login. */
import type { ListNotificationsDto } from "./notifications/dto/list-notifications.dto";
import { breathe } from "./common/utils";
import { HttpException } from "./nest";
import { NotificationsService } from "./notifications/notifications.service";
import { PrepProcessor, PrepService } from "./prep/prep.service";
import { PrismaService } from "./prisma/prisma.service";
import type { Storage } from "./prisma/store";
import { QueueService } from "./queue/queue";
import { KeptSettleService } from "./scheduler/io/kept-settle.service";
import { StewardService } from "./scheduler/io/steward.service";
import { SyncConflictProcessor } from "./scheduler/io/sync-conflict.processor";
import { PythonClient } from "./scheduler/python.client";
import { SchedulerService } from "./scheduler/scheduler.service";
import { SessionSearchService } from "./sessions/session-search.service";
import { SessionsService } from "./sessions/sessions.service";
import { SessionWriterService } from "./ingestion/session-writer.service";
import { SyncConflictsService } from "./ingestion/sync-conflicts.service";
import { DeviceEventsService } from "./ingestion/device-events.service";
import { UsersService } from "./users/users.service";
import { toUserResponse } from "./users/user-response";
import type { User } from "./generated/prisma";
import { notifySessionsMutated } from "@/lib/session-cache";

export const LOCAL_USER_ID = "local";

export interface Request { method: string; path: string; body?: any; query?: Record<string, any> } // eslint-disable-line @typescript-eslint/no-explicit-any
export interface Response { status: number; data: unknown }
export type Ctx = { user: User; body: any; query: Record<string, any>; p: string[] }; // eslint-disable-line @typescript-eslint/no-explicit-any
/** `free`: runs outside `Server.serial`, because it waits on the campus; it takes the lock itself to write. */
export type Route = [method: string, path: RegExp, run: (c: Ctx) => Promise<unknown>, free?: true];

/** Extra routes other modules add (campus accounts, reader). */
export type Extension = (s: Server) => Route[];

export class Server {
  readonly queue = new QueueService();
  readonly scheduler: SchedulerService;
  readonly sessions: SessionsService;
  readonly search: SessionSearchService;
  readonly notifications: NotificationsService;
  readonly prep: PrepService;
  readonly users: UsersService;
  readonly conflicts: SyncConflictsService;
  readonly writer: SessionWriterService;
  readonly device: DeviceEventsService;
  readonly steward: StewardService;
  readonly kept: KeptSettleService;
  private routes: Route[];
  private lock: Promise<unknown> = Promise.resolve();

  constructor(readonly prisma: PrismaService, extensions: Extension[] = []) {
    const q = this.queue;
    q.serial = (fn) => this.serial(fn);
    this.scheduler = new SchedulerService(prisma, new PythonClient());
    this.sessions = new SessionsService(prisma, this.scheduler);
    this.search = new SessionSearchService(prisma);
    this.notifications = new NotificationsService(prisma);
    this.prep = new PrepService(prisma, this.scheduler);
    new PrepProcessor(q, prisma, this.prep);
    this.conflicts = new SyncConflictsService(prisma, this.notifications, q);
    new SyncConflictProcessor(q, prisma, this.notifications, this.scheduler);
    this.writer = new SessionWriterService(prisma, this.notifications, this.conflicts, q);
    this.device = new DeviceEventsService(prisma, this.conflicts);
    this.users = new UsersService(prisma);
    this.steward = new StewardService(prisma, this.scheduler, this.notifications);
    this.kept = new KeptSettleService(this.scheduler);
    this.routes = [...this.core(), ...extensions.flatMap((e) => e(this))];
  }

  static async open(storage: Storage, extensions: Extension[] = []): Promise<Server> {
    const prisma = new PrismaService(storage);
    await prisma.store.open();
    const s = new Server(prisma, extensions);
    await s.user();
    return s;
  }

  /** Runs `fn` after every earlier request and job: the services assume one writer, as zenflow's per-user lock gave them. */
  serial<T>(fn: () => Promise<T>): Promise<T> {
    // The lock is held while it breathes, so order and atomicity stay.
    const run = this.lock.then(breathe).then(fn);
    this.lock = run.catch(() => undefined);
    return run;
  }

  /** The one local user, made on first open. */
  async user(): Promise<User> {
    return (await this.prisma.user.findUnique({ where: { id: LOCAL_USER_ID } }))
      ?? this.prisma.user.create({ data: { id: LOCAL_USER_ID, name: "", email: "me@zen.local", timezone: "Asia/Saigon", onboardedAt: new Date() } });
  }

  /** The periodic work zenflow ran as crons: settle kept slots, replan missed ones and the morning note. */
  async tick(now = new Date()): Promise<void> {
    await this.serial(() => this.scheduler.settleDue(now));
    await this.serial(() => this.steward.tick(now));
    await this.queue.drain();
    await this.prisma.store.flush();
  }

  /** Plans the prep that is missing or stale after a write. It lands after the write is answered, so the screens are told when it changed something. */
  private async prepExams(): Promise<void> {
    const size = async () => (await this.prisma.session.count()) + (await this.prisma.sessionEvent.count());
    try {
      const had = await size();
      await this.serial(() => this.writer.queueExamPreps(LOCAL_USER_ID, new Date()));
      await this.queue.drain();
      if ((await size()) === had) return;
      await this.prisma.store.flush();
      notifySessionsMutated();
    } catch (e) { console.warn("exam prep", e); }
  }

  async handle(req: Request): Promise<Response> {
    const path = req.path.replace(/^\/api\/v\d+/, "").replace(/\?.*$/, "").replace(/\/+$/, "") || "/";
    for (const [method, re, run, free] of this.routes) {
      const m = method === req.method.toUpperCase() ? re.exec(path) : null;
      if (!m) continue;
      try {
        const answer = async () => run({ user: await this.user(), body: req.body ?? {}, query: req.query ?? {}, p: m.slice(1).map(decodeURIComponent) });
        const data = await (free ? answer() : this.serial(answer));
        // zen: an exam the student typed gets prep too, as a synced one does
        if (req.method.toUpperCase() !== "GET" && path.startsWith("/sessions") && !path.includes("/preview")) void this.prepExams();
        void this.prisma.store.flush();
        return { status: 200, data: data && typeof data === "object" && "success" in data ? data : { success: true, data } };
      } catch (e) {
        if (e instanceof HttpException) {
          const r = e.getResponse();
          return { status: e.getStatus(), data: typeof r === "string" ? { statusCode: e.getStatus(), message: r } : { statusCode: e.getStatus(), ...r } };
        }
        console.warn(`local ${req.method} ${path}`, e);
        return { status: 500, data: { statusCode: 500, message: (e as Error).message } };
      }
    }
    return { status: 404, data: { statusCode: 404, message: `Cannot ${req.method} ${path}` } };
  }

  private core(): Route[] {
    const S = this.sessions, N = this.notifications;
    const id = "([^/]+)";
    const r = (method: string, path: string, run: Route[2]): Route => [method, new RegExp(`^${path}$`), run];
    const csv = (v: unknown) => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : v);
    return [
      r("GET", "/health/ready", async () => ({ status: "ok" })),
      r("GET", "/auth/me", async ({ user }) => toUserResponse(user)),
      r("POST", "/auth/logout", async () => null),
      r("GET", "/users/me", async ({ user }) => toUserResponse(user)),
      r("PATCH", "/users/update/basic-info", async ({ user, body }) => toUserResponse(await this.users.update(user.id, body))),
      r("PATCH", "/users/update/calendar-target", async ({ user, body }) => toUserResponse(await this.users.setCalendarTarget(user.id, body.target))),
      r("POST", "/devices", async () => null),
      r("DELETE", "/devices", async () => null),

      r("POST", "/sessions", async ({ user, body }) => S.create(body, user)),
      r("POST", "/sessions/preview", async ({ user, body }) => S.preview(body, user)),
      r("POST", "/sessions/preview/batch", async ({ user, body }) => S.previewBatch(body.items, user)),
      r("GET", "/sessions", async ({ user, query }) => S.list({ ...query, types: csv(query.types) } as never, user)),
      r("GET", "/sessions/search", async ({ user, query }) => this.search.search(String(query.q ?? ""), user)),
      r("PUT", "/sessions/device", async ({ user, body }) => this.device.sync(body, user)),
      r("PATCH", `/sessions/series/${id}`, async ({ user, body, p }) => S.patchSeries(p[0], body, user)),
      r("POST", `/sessions/plans/${id}/undo`, async ({ user, p }) => S.undo(p[0], user)),
      r("GET", `/sessions/${id}`, async ({ user, p }) => S.get(p[0], user)),
      r("PATCH", `/sessions/${id}`, async ({ user, body, p }) => S.update(p[0], body, user)),
      r("POST", `/sessions/${id}/preview`, async ({ user, body, p }) => S.previewEdit(p[0], body, user)),
      r("POST", `/sessions/${id}/complete`, async ({ user, p }) => S.complete(p[0], user)),
      r("POST", `/sessions/${id}/continue`, async ({ user, p }) => S.continue(p[0], user)),
      r("POST", `/sessions/${id}/later`, async ({ user, p }) => S.later(p[0], user)),
      r("DELETE", `/sessions/${id}`, async ({ user, p }) => S.remove(p[0], user)),

      r("GET", "/notifications", async ({ user, query }) => N.list(user, { limit: Number(query.limit ?? 20), offset: Number(query.offset ?? 0) } as ListNotificationsDto)),
      r("PATCH", `/notifications/${id}/read`, async ({ user, p }) => N.markRead(user, p[0])),
      r("PATCH", `/notifications/${id}/action-taken`, async ({ user, p }) => N.markActionTaken(user, p[0])),
      r("POST", `/notifications/${id}/reschedule-conflicts`, async ({ user, p }) => {
        const row = await N.findConflict(user, p[0]);
        const result = await this.scheduler.rescheduleAll(user, row.conflictSessionIds);
        await N.markActionTaken(user, p[0]);
        return {
          success: true,
          message: `Rescheduled ${result.rescheduled.length} plan(s)`,
          data: { rescheduled: result.rescheduled.map((x) => ({ id: x.id, from: x.from.toISOString(), to: x.to.toISOString() })), failedSessionIds: result.failedSessionIds },
        };
      }),
      r("DELETE", `/notifications/${id}`, async ({ user, p }) => N.remove(user, p[0])),
    ];
  }
}
