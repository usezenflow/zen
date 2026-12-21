/** Wire shapes of zenflow's steward (`packages/shared/src/steward.ts`, `placement.ts`). Instants are epoch ms. */

export interface IntervalMs { startMs: number; endMs: number }

/** What a flexible task is for. */
export type TaskKind = "STUDY" | "EXAM_PREP" | "WORK" | "SOCIAL" | "PERSONAL";

/** LinUCB state, dim 31: `a` is row-major dim x dim, `b` has dim cells. Empty arrays are cold. */
export interface Learned { a: number[]; b: number[] }

export type LearnSignal = "KEPT" | "DRAG" | "DONE";

export interface Slot { startMs: number; durationMinutes: number }

export type ChangeReason = "moved" | "shortened" | "split" | "deferred" | "late";

export interface Change {
  id: string;
  title: string;
  reason: ChangeReason;
  from: Slot | null;
  to: Slot[];
  /** Placed outside its stated hours because none fit before the deadline. */
  outside?: boolean;
  /** Placed before the task's not-before because nothing after it fit before the deadline. */
  early?: boolean;
}

/** One flexible piece of work: a task, or all open sittings of a plan or prep. */
export interface Piece {
  id: string;
  kind: TaskKind;
  workMinutes: number;
  /** The least a guessed length may shrink to; absent keeps `workMinutes`. */
  minWorkMinutes?: number;
  arrivalMs: number;
  deadlineMs: number;
  /** Earliest start; nothing is placed before it. */
  notBeforeMs?: number;
  /** The task's own not-before: dropped (and the change marked early) when nothing after it fits. */
  preferAfterMs?: number;
  /** The start Later sent it away from. */
  awayMs?: number;
  minSit: number;
  maxSit: number;
  slots: Slot[];
  /** The caller edited it: every sitting not yet started is placed again. */
  open?: boolean;
  seriesId?: string;
  /** Allowed local minutes of day [lo, hi); hi may pass 1440. Empty or absent is any time. */
  ranges?: [number, number][];
  /** Allowed local days since 1970-01-01. Empty or absent is any day. */
  days?: number[];
}

export interface PlanRequest { nowMs: number; timezone: string; pieces: Piece[]; fixed: IntervalMs[]; learned: Learned }
export interface PlanResponse { changes: Change[]; later: string[] }

export interface UpdateRequest {
  timezone: string;
  durationMinutes: number;
  kind: TaskKind;
  signal: LearnSignal;
  oldStartMs: number;
  /** Read only with DRAG. */
  newStartMs?: number;
  arrivalMs: number;
  deadlineMs: number;
  learned: Learned;
}
