# Scheduler

[← Architecture](README.md)

The scheduler decides *when*. It places flexible work (tasks and assignments with a deadline) on a 30 minute grid around fixed time, and learns from what you do which hours suit you. [`src/steward`](../../src/steward/index.ts) is the pure planner, with two entry points, `plan()` and `learn()`. [`SchedulerService`](../../src/server/scheduler/scheduler.service.ts) loads rows for it and saves its answer.

## What goes in

The planner takes **pieces** and **fixed time**. A piece is one task, or the open sittings of a split plan or exam prep: minutes of work, a deadline, and optionally an earliest start, times of day and days. Fixed time is what has no deadline, such as lectures, exams and events. A deadline more than 120 days away counts as day 120, and an exam that far off gets its prep once it is nearer. A repeating task fills the next 30 days.

A new task with no stated start prefers to start an hour from now. That lead is dropped when the task is due within 3 hours, or when keeping it would put the first sitting further into the night than starting now.

## How a piece is placed

Pieces are taken by earliest deadline, those with stated hours first. For each, [`plan()`](../../src/steward/plan.ts) tries these in turn:

1. Free waking time, in sittings of an hour or more.
2. A shorter total, when the length was a guess.
3. Making room by moving work that is due later.
4. Shorter sittings.
5. Any hour: free time, a start right now when the deadline is under 3 hours away, moving other work, then wider stated hours.
6. Past the deadline, marked late. A task is never refused.

Sittings are 30 minutes to 2 hours, and up to 4 for exam or assignment prep when the days are short. A plan takes at most 3 a day while the deadline leaves room to spread them. A start that keeps 15 minutes clear of fixed time wins over one that touches it.

## How a start is scored

Among the starts that qualify, the score in [`score.ts`](../../src/steward/score.ts) is:

- the learned value of its hours ([linucb.md](linucb.md)),
- minus a cost for waiting, which grows with the logarithm of the days waited,
- minus a cost for a busy day, which rises steeply as the day fills,
- minus a small cost for each sitting of the same plan already on that day.

Revision for an exam is spread instead: its sittings take turns across the window, the last one aimed at the day before the exam, though a revision sitting you send later or miss is redone soon.

All of these are preferences. No hour is closed: work goes at night when nothing else fits before the deadline, or once you have finished or dragged tasks there.

## Missed work

A flexible sitting that ended unfinished is planned again before its deadline the next day, the first time the app opens or runs in the background ([`replanMissed`](../../src/server/scheduler/scheduler.service.ts)). The other sittings of its plan stay, though work due later may shift to make room. A repeat's missed day, a task past its deadline and a task you moved by hand that day stay put. The morning notice says how many were moved, or the first run after it when the phone was not woken at 07:00 ([`steward.service.ts`](../../src/server/scheduler/io/steward.service.ts)).

## What it learns from

Finishing a task and dragging it to another time teach the planner. A start time that passes teaches nothing; it is recorded as kept for the anonymous [stats](analytics.md).

## Code

| Open | Look for |
| --- | --- |
| [`scheduler.service.ts`](../../src/server/scheduler/scheduler.service.ts) | `plan`, `commit`, `undo`, `learn`, `replanMissed` |
| [`plan.ts`](../../src/steward/plan.ts) | `plan`, the order above |
| [`score.ts`](../../src/steward/score.ts) | `slotScores`, `waitPenalty` |
| [`linucb.ts`](../../src/steward/linucb.ts), [`learn.ts`](../../src/steward/learn.ts) | the model and its update |
| [`plan.test.ts`](../../src/steward/plan.test.ts) | behaviour, and 390 recorded plans |
