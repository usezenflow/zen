# LinUCB: how zen learns your hours

[← Scheduler](scheduler.md) · [← Architecture](README.md)

A linear contextual bandit answers one question for the scheduler: **how well does this start suit this task, for you?** It lives in [`linucb.ts`](../../src/steward/linucb.ts), and its state stays on the phone.

## The 31 numbers

[`features()`](../../src/steward/linucb.ts) describes a task at a start time:

| Numbers | What they hold |
| --- | --- |
| 24 | the hours of the day the sitting covers. An hour shares what it learns with its neighbours around the clock |
| 3 | time of day for social tasks |
| 3 | time of day for personal tasks |
| 1 | pace: how far into the task's window the start is |

## Score

The model keeps a matrix `A` and a vector `b`. The weights are the ridge solution `θ` (ridge 1) around a cold prior: day hours high, meal hours lower, night low, sleeping hours lowest. A start scores

```
2 × (θ·x + 0.1 × √(xᵀ A⁻¹ x))
```

The second term favours what has little evidence. It gives no bonus for starting in the late half of a window. Exam revision has the same features and rewards as study; only the [scheduler](scheduler.md) times it differently.

## Learning

[`learn()`](../../src/steward/learn.ts) adds `x xᵀ` to `A` and `reward × x` to `b`:

| You | Reward |
| --- | --- |
| finish a task | +1 on its start |
| drag it to another time | −1 on the old start, +1 on the new one |

A night hour counts as one you use once its learned value is high enough, which takes about two such signals.
