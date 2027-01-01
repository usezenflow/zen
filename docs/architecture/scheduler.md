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
2. **Window.** A replan ripples: first the neighbours in the same day, then one day, then three, and the whole plan only when needed. When a task is put by hand on one sitting of a split plan, that sitting moves and the other sittings keep their times. Then every moved piece is audited against its best slot in the next 30 days. If one lands worse than allowed, the window widens.
3. **Score.** `place.ts` scores every cell of a 15-minute grid inside your day bounds (`bounds.ts`). Defaults hold until zen has learned your own awake window. A cell's score combines:
   - **Preference** from LinUCB (`linucb.ts`): 24 hour arms plus part-of-day arms. The context is weekend, load, deadline pressure, kind, what came right before, energy, similarity to past tasks, and weekday (`features.ts`). Evidence fades with a 14-day half-life, and hours share evidence with their neighbours through kernels on a 24-hour circle. The whole thing, step by step: [linucb.md](linucb.md), including the [24-hour kernels](linucb.md#the-24-hour-kernels).
   - **Value** (`value.ts`): aim early in the window before a deadline. Leaving a prior slot costs something, so nothing moves without a cause.
   - **Day before night** ([plan.ts](../../src/steward/plan.ts)): work goes in waking hours first, in sittings of an hour or more. The night is used only when nothing else fits before the deadline, or once you have done or moved tasks there.
   - **Zen rules** (`zen.ts`): rest, early, night, balance. Each weighs zero until your own history shows that breaking it lowers completion. You can also make one strict.
4. **Explain.** `explain.ts` picks the strongest reason for the day, the part and the length. `grounded.ts` lets a reason be said only while the fact it states is still true.

## How it learns

- `learn()` turns each outcome (done, moved away from, missed) into a reward for the arm that was used, and updates that arm.
- `habits.ts` uses the title embedding to find similar past tasks: how long they really took, how often they slipped.
- `model.ts` keeps rest after classes (a median of your own samples) and guesses from drags ("việc học để chiều") that you can confirm as a rule.
- `insights.ts`, `mine.ts` and `atlas.ts` turn all of this into findings with error bars. A contrast is said only once both sides have enough outcomes.

## Proving it before it ships

`sim.ts` and the persona bench run synthetic users against the real `plan()` and `learn()`. See [eval.md](eval.md). In the original 30-day simulation the full model kept 0.58 of placements, against 0.43 for hour-only LinUCB and 0.27 for greedy ([ADR-0001](../adr/0001-local-first.md)). These are simulated, not field results.

## Code

![Scheduler in code](code-scheduler.svg)

| # | Open | Look for |
| --- | --- | --- |
| 1 | [apply.ts:548](../../src/lib/apply.ts#L548) `transactRun` → `runPlan` | who asks for a plan, and with what window |
| 2 | [policy.ts:67](../../src/planner/policy.ts#L67) `plan`, [policy.ts:162](../../src/planner/policy.ts#L162) `planOnce` | start here. [split.ts:2](../../src/planner/split.ts#L2) `split`, [prep.ts:46](../../src/planner/prep.ts#L46) `preps` cut the work |
| 3 | [policy.ts:319](../../src/planner/policy.ts#L319) `posteriorOf`, [policy.ts:389](../../src/planner/policy.ts#L389) the explorer, [policy.ts:412](../../src/planner/policy.ts#L412) `primeBatch`, [policy.ts:425](../../src/planner/policy.ts#L425) `linAll` | the scoring setup |
| 4 | [habits.ts:116](../../src/planner/habits.ts#L116) `neighbors`, [habits.ts:39](../../src/planner/habits.ts#L39) `effort`, [habits.ts:25](../../src/planner/habits.ts#L25) `peakHour` | your history |
| 5 | [features.ts:50](../../src/planner/features.ts#L50) `features` | the 31 numbers ([linucb.md](linucb.md)) |
| 6 | [linucb.ts](../../src/planner/linucb.ts) | beliefs and scores ([linucb.md](linucb.md)) |
| 7 | [policy.ts:454](../../src/planner/policy.ts#L454) → [place.ts:117](../../src/planner/place.ts#L117) `solve`, [place.ts:79](../../src/planner/place.ts#L79) `cells`, [place.ts:106](../../src/planner/place.ts#L106) `awake` | the solver |
| 8 | [value.ts:102](../../src/planner/value.ts#L102) `startValue`, [value.ts:58](../../src/planner/value.ts#L58) `moveCost`, [zen.ts:21](../../src/planner/zen.ts#L21) `zenWeights` | the other scores |
| 9 | [policy.ts:552](../../src/planner/policy.ts#L552) `whyOf` → [explain.ts:34](../../src/planner/explain.ts#L34) | reasons, kept honest by `grounded.ts` |
| 10 | [model.ts:37](../../src/planner/model.ts#L37) `newModel`, [model.ts:73](../../src/planner/model.ts#L73) `migrateModel` | the saved state |
| 11 | [insights.ts:44](../../src/planner/insights.ts#L44) `insights` | what Mặt hồ shows |

Learning side: [policy.ts:781](../../src/planner/policy.ts#L781) `learn`, covered step by step in [linucb.md](linucb.md).
