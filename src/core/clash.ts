// Urgent clash: tasks want the same time before their deadlines. Times are minutes on one day's clock.
export interface ClashTask { id: string; due: number; len: number; isNew?: boolean; at?: [number, number] }
export type Span = [number, number];
export interface Outcomes {
  short: number; // minutes missing; overlap minutes for a block
  cut: Span[] | null; // split per task in deadline order; null when a slice is under 5 or the new item is a block
  late: { id: string; end: number }; // the task that runs late, and where it ends
  plans: { split?: Span[]; par: Span[]; late: Span[] }; // one span per task in deadline order
}

const floor5 = (m: number) => Math.floor(m / 5) * 5;

// Each task in turn gets weight 1/(due - now) of what remains up to the last deadline, capped by its len and own deadline.
export function split(now: number, tasks: ClashTask[]): Span[] {
  const end = Math.max(...tasks.map((t) => t.due));
  const w = (t: ClashTask) => 1 / (t.due - now);
  let at = now;
  return tasks.map((t, i) => {
    const share = (w(t) / tasks.slice(i).reduce((s, x) => s + w(x), 0)) * (end - at);
    const m = floor5(Math.min(share, t.len, t.due - at));
    return [at, (at += m)];
  });
}

export function outcomes(now: number, tasks: ClashTask[]): Outcomes {
  const byDue = (t: ClashTask): Span => {
    const a = Math.max(now, t.due - t.len);
    return [a, a + t.len];
  };
  const blk = tasks.find((t) => t.isNew)?.at;
  if (blk) {
    const u = tasks.find((t) => !t.isNew && !t.at)!;
    const keep = byDue(u);
    let at = blk[1];
    const late = tasks.map((t): Span => (t.at ?? [at, (at += t.len)]));
    return {
      short: Math.max(0, Math.min(keep[1], blk[1]) - Math.max(keep[0], blk[0])),
      cut: null,
      late: { id: u.id, end: blk[1] + u.len },
      plans: { par: tasks.map((t) => t.at ?? byDue(t)), late },
    };
  }
  const end = Math.max(...tasks.map((t) => t.due));
  const cut = split(now, tasks);
  let at = now;
  const seq = tasks.map((t): Span => [at, (at += t.len)]);
  const i = Math.max(0, tasks.findIndex((t, j) => seq[j][1] > t.due));
  const ok = cut.every(([a, b]) => b - a >= 5);
  return {
    short: tasks.reduce((s, t) => s + t.len, 0) - (end - now),
    cut: ok ? cut : null,
    late: { id: tasks[i].id, end: seq[i][1] },
    plans: { split: ok ? cut : undefined, par: tasks.map(byDue), late: seq },
  };
}
