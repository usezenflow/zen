/** The on-device job queue: zenflow's BullMQ queues reduced to one process. A job runs after the request that queued it;
 *  a second enqueue under a pending id is a no-op, as in BullMQ. A failed job is logged and dropped: the next sync queues it again. */
import { Logger } from "../nest";
import type { PrepJobData, SyncConflictJobData } from "./types";

export interface Job<T> { id: string; data: T }
interface Def<T> { name: string; _?: T }
const def = <T>(name: string): Def<T> => ({ name });

export const PREP_QUEUE = def<PrepJobData>("prep-plan");
export const SYNC_CONFLICT_QUEUE = def<SyncConflictJobData>("sync-conflict");

/** Job id; a second enqueue with the same key is a no-op while the job is pending. */
export const idempotencyKey = (...parts: Array<string | number | Date>) =>
  parts.map((p) => (p instanceof Date ? p.getTime() : String(p))).join("_").replace(/:/g, "-");
export const prepJobId = (parentSessionId: string) => idempotencyKey("prep", parentSessionId);
export const assignmentJobId = (externalKey: string) => idempotencyKey("prep", "assign", externalKey);
export const replanJobId = (externalKey: string, deadline: Date) => idempotencyKey("prep", "replan", externalKey, deadline.toISOString());

type Handler = (job: Job<any>) => Promise<unknown>; // eslint-disable-line @typescript-eslint/no-explicit-any

export class QueueService {
  private readonly logger = new Logger("Queue");
  private readonly handlers = new Map<string, Handler>();
  private readonly pending = new Map<string, ReturnType<typeof setTimeout>>();
  private running = Promise.resolve();
  /** Wraps each job run, so jobs and requests never interleave (the app sets it to the server's lock). */
  serial: <T>(fn: () => Promise<T>) => Promise<T> = (fn) => fn();

  register<T>(q: Def<T>, fn: (job: Job<T>) => Promise<unknown>) { this.handlers.set(q.name, fn as Handler); }

  async enqueueBestEffort<T>(q: Def<T>, data: T, opts: { jobId?: string; delay?: number } = {}): Promise<Job<T> | null> {
    const id = `${q.name}:${opts.jobId ?? Math.random().toString(36).slice(2)}`;
    if (this.pending.has(id)) return null;
    this.pending.set(id, setTimeout(() => {
      this.pending.delete(id);
      const run = this.handlers.get(q.name);
      if (!run) return this.logger.warn(`no worker for ${q.name}`);
      this.running = this.running.then(() => this.serial(() => run({ id, data }))).then(() => undefined, (e) => this.logger.warn(`${q.name} job failed: ${(e as Error).message}`));
    }, opts.delay ?? 0));
    return { id, data };
  }

  async remove<T>(q: Def<T>, jobId: string): Promise<void> {
    const id = `${q.name}:${jobId}`, t = this.pending.get(id);
    if (t) { clearTimeout(t); this.pending.delete(id); }
  }

  /** Resolves once every queued job has run; for tests and the background task. */
  async drain(): Promise<void> {
    while (this.pending.size) await new Promise((r) => setTimeout(r, 5));
    await this.running;
  }
}
