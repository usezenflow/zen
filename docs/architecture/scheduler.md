# Scheduler

[← Architecture](README.md)

The scheduler decides *when*. It places every task in a free slot before its deadline, moves only what a change forces it to, and learns from every outcome which hours suit you. It lives in `src/planner`, is pure TypeScript, and is entered through `plan()` and `learn()` in `policy.ts`.

![Scheduler](scheduler.svg)

| # | From → to | What flows |
| --- | --- | --- |
| 1 | Apply → Policy | `plan()` on a new, edited or freed task, and `learn()` on done, moved, missed |
| 2 | Policy → Sittings and prep | Long work cut into sittings of whole half hours. Exams get prep sized by format |
| 3 | Policy → Placement | Pieces to place, with the replan window: the ripple's days, or the whole plan |
| 4 | Placement → Value and zen rules | Each candidate slot's deadline aim, move cost and rule weights |
| 5 | Placement → Features | The context vector for each candidate hour |
| 6 | Features → LinUCB | Scores per hour arm, with an exploration bonus |
| 7 | Policy → Habits | Real effort and slip of similar past titles |
| 8 | Policy → LinUCB | `learn()`: the outcome updates the arm that was chosen |
| 9 | LinUCB → Model | Arms and priors, saved as plain JSON in the store |
| 10 | Placement → Reasons | Why this day, this part of the day, this length |
| 11 | Model → Insights | Weights and outcomes turned into findings |
| 12 | Insights → Screens | Mặt hồ: your best hours, what zen learned |
| 13 | Reasons → Screens | The line zen says after placing something |

## How a placement is chosen

1. **Cut.** `split.ts` breaks work over two hours into even sittings, and `prep.ts` adds exam prep by format, scaled by your marks.
2. **Window.** A replan ripples: first the neighbours in the same day, then one day, then three, and the whole plan only when needed. Then every moved piece is audited against its best slot in the next 30 days. If one lands worse than allowed, the window widens.
3. **Score.** `place.ts` scores every cell of a 15-minute grid inside your day bounds (`bounds.ts`). Defaults hold until zen has learned your own awake window. A cell's score combines:
   - **Preference** from LinUCB (`linucb.ts`): 24 hour arms plus part-of-day arms. The context is weekend, load, deadline pressure, kind, what came right before, energy, similarity to past tasks, and weekday (`features.ts`). Evidence fades with a 14-day half-life.
   - **Value** (`value.ts`): aim early in the window before a deadline. Leaving a prior slot costs something, so nothing moves without a cause.
   - **Zen rules** (`zen.ts`): rest, early, night, balance. Each weighs zero until your own history shows that breaking it lowers completion. You can also make one strict.
4. **Explain.** `explain.ts` picks the strongest reason for the day, the part and the length. `grounded.ts` lets a reason be said only while the fact it states is still true.

## How it learns

- `learn()` turns each outcome (done, moved away from, missed) into a reward for the arm that was used, and updates that arm.
- `habits.ts` uses the title embedding to find similar past tasks: how long they really took, how often they slipped.
- `model.ts` keeps rest after classes (a median of your own samples) and guesses from drags ("việc học để chiều") that you can confirm as a rule.
- `insights.ts`, `mine.ts` and `atlas.ts` turn all of this into findings with error bars. A contrast is said only once both sides have enough outcomes.

## Proving it before it ships

`sim.ts` runs synthetic users over 30 days and compares policies. Mean of 5 seeds ([ADR-0001](../adr/0001-local-first.md)):

| Policy | Kept rate | Drag |
| --- | --- | --- |
| Full model | 0.58 | 0.26 |
| LinUCB, hour only | 0.43 | 0.43 |
| Greedy | 0.27 | 0.71 |

These are simulated, not field results. `src/planner/bench` and the `*.grid.test.ts` sweeps guard against regressions.
