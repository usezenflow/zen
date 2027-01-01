/** Learn from one placement outcome: A += x x^T, b += reward x on the start. From zenflow's `services/bandit/src/learn.py`. */
import { DIM, features, inDay, stateOf } from "./linucb";
import { DAY_MS, GRID_MS, utcOffset } from "./score";
import type { Learned, UpdateRequest } from "./types";

const REWARD = { KEPT: 1.0, DONE: 1.0 } as const;

/** KEPT and DONE credit +1 on the start. A DRAG debits the old start by 1 and credits the new one by 1.
 *  A KEPT at night teaches nothing: the student slept through it, and crediting it would bring the next task there. */
export function learn(req: UpdateRequest): Learned {
  if (req.signal === "DRAG" && req.newStartMs == null) throw new Error("DRAG needs newStartMs");
  const credits: [number, number][] = req.signal === "DRAG" ? [[req.oldStartMs, -1], [req.newStartMs!, 1]] : [[req.oldStartMs, REWARD[req.signal]]];
  const { a, b } = stateOf(req.learned);
  for (const [start, reward] of credits) {
    const halves = Array.from({ length: Math.max(1, Math.floor(req.durationMinutes / 30)) }, (_, i) => {
      const c = start + i * GRID_MS, local = c + utcOffset(c, req.timezone);
      return Math.floor((((local % DAY_MS) + DAY_MS) % DAY_MS) / GRID_MS);
    });
    if (req.signal === "KEPT" && !inDay(halves)) continue;
    const x = features(req.kind, req.arrivalMs, req.deadlineMs, start, halves);
    for (let i = 0; i < DIM; i++) {
      for (let j = 0; j < DIM; j++) a[i][j] += x[i] * x[j];
      b[i] += reward * x[i];
    }
  }
  return { a: a.flat(), b };
}
