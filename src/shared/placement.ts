/**
 * Wire contract between the backend and the Python placer (`services/bandit`,
 * `docs/backend/scheduler.md`). JSON, camelCase, epoch-ms instants.
 */

export interface IntervalMs {
  startMs: number;
  endMs: number;
}

/** What a flexible task is for. */
export type TaskKind = "STUDY" | "EXAM_PREP" | "WORK" | "SOCIAL" | "PERSONAL";

/** LinUCB state, dim 31: `a` is row-major dim x dim, `b` has dim cells. Empty arrays are cold. */
export interface Learned {
  a: number[];
  b: number[];
}

/** What the student did with a proposal at `oldStartMs`. */
export type LearnSignal = "KEPT" | "DRAG" | "DONE";

/** `POST /v1/update`. */
export interface UpdateRequest {
  timezone: string;
  durationMinutes: number;
  kind: TaskKind;
  signal: LearnSignal;
  oldStartMs: number;
  /** The new start; read only with `DRAG`. */
  newStartMs?: number;
  /** When the task arrived; places the start in its window for the pace feature. */
  arrivalMs: number;
  /** Deadline of the task; ends the window for the pace feature. */
  deadlineMs: number;
  learned: Learned;
}

export interface UpdateResponse {
  learned: Learned;
}
