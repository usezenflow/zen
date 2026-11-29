# LinUCB: how zen learns your hours

[← Scheduler](scheduler.md) · [← Architecture](README.md)

LinUCB is the part of the scheduler that answers one question: **how well does this hour suit this task, for you?** It is a contextual bandit. Each of the 24 hours of the day is an "arm". Every time zen places a task, it pulls an arm (picks an hour). Every time you keep, finish, move or postpone that task, the arm gets a reward. Over time each hour builds a belief about which kinds of task, in which situations, work there.

It is about 230 lines in [`src/planner/linucb.ts`](../../src/planner/linucb.ts), plus the reward rules in [`policy.ts`](../../src/planner/policy.ts#L756).

![The LinUCB loop](linucb-loop.svg)

| # | Step | In one sentence |
| --- | --- | --- |
| 1 | Describe the slot | Turn "this task at this time" into 31 numbers, `x` |
| 2 | Each hour's belief | Each hour keeps a matrix `A` and a vector `b`; its belief is `θ = A⁻¹b` |
| 3 | Score | Expected fit `θ·x`, plus a curiosity bonus `α·√(xᵀA⁻¹x)` for the one test of the day |
| 4 | You act | Keep it, tick it, push it later, drag it, delete it |
| 5 | Reward | Each of those is a number |
| 6 | Learn | Add the outcome into that hour's `A` and `b`, then back to step 2 |

## 1. The context `x`: describing a slot

[`features()`](../../src/planner/features.ts#L50) builds a vector of `D = 31` numbers for one task at one start time:

| Index | Name | Value | What it lets zen learn |
| --- | --- | --- | --- |
| 0 | bias | always 1 | how good this hour is in general |
| 1 | weekend | 1 on Sat/Sun | weekends are different |
| 2 | busy | hours of classes that day ÷ 8, max 1 | heavy days leave less energy |
| 3 | due | `e^(−hours to deadline / 24)` | urgent work at this hour |
| 4–12 | kind | one-hot over 9 kinds (study, exercise, chores, social, other, work, errand, finance, self) | gym at 6, study at 9 |
| 13–21 | after | one-hot: the kind of block that ended in the hour before | work right after class, or not |
| 22 | energy | a bell curve around your peak hour (median of the hours you finished things, last 14 days) | your rhythm |
| 23 | similar | how alike past tasks did near this hour | "Ôn Giải tích" behaves like "Ôn Toán" |
| 24–30 | weekday | one-hot Sunday…Saturday | Mondays differ from Fridays |

Only a few entries are non-zero at once, which makes it cheap to score.

## 2. The belief: `A`, `b` and `θ`

Each hour arm is an `Arm { A, b }` ([linucb.ts:20](../../src/planner/linucb.ts#L20)):

- **`A`** (31×31) is the evidence: the sum of `x·xᵀ` over every outcome seen at that hour, plus a prior. A big `A` in some direction means "I have seen many slots like this".
- **`b`** (31) is the reward-weighted evidence: the sum of `r·x`.
- **`θ = A⁻¹b`** (31) is the belief, a weight per feature. This is ridge regression: θ is the line that best predicts reward from `x`, pulled toward the prior when evidence is thin.

[`prepare()`](../../src/planner/linucb.ts#L152) inverts every `A` (Gauss-Jordan, [`invert`](../../src/planner/linucb.ts#L122)) once per plan, not once per slot.

**Parts of the day lend a hand.** Besides the 24 hour arms there are 4 part arms (sáng, trưa, chiều, tối). Each hour's belief is its own θ plus `0.5 ×` its part's θ ([`LAMBDA_PART`](../../src/planner/linucb.ts#L53)). So evidence at 9:00 also helps 10:00, which may have none of its own. [`posteriorOf()`](../../src/planner/linucb.ts#L167) is the one function the planner, Mặt hồ and the atlas all read.

**The prior** ([`coldArms`](../../src/planner/linucb.ts#L39)): before any evidence, each hour starts with a default day shape (`curve`): bumps around 10:00 and 16:00, dips at lunch and dinner, low at night. Each kind gets a small hint too (`kindCurve`): exercise early or late afternoon, errands late morning, self-care first thing and before sleep. Weekday weights start stiff (`LAMBDA_DOW = 200`), so a few outcomes never read as a weekday habit. The priors are small, so your real outcomes override them within days.

**Forgetting** ([`decayArms`](../../src/planner/linucb.ts#L71)): before each plan and each learn, every arm fades toward its prior with a 14-day half-life. Evidence from a month ago counts a quarter. A habit you dropped fades, and a model with no outcomes never looks learned.

## 3. Inference: scoring a slot

[`ucb()`](../../src/planner/linucb.ts#L176):

```
score = θ·x  +  α · √(xᵀ A⁻¹ x)
        ─────     ──────────────
        expected   doubt: how little evidence
        fit        backs this kind of slot
```

- **`θ·x`** is what zen expects from this slot, given everything it has learned.
- **`√(xᵀA⁻¹x)`** is the doubt. It is large for situations zen has rarely seen.
- **`α`** is the curiosity. In zen it is `0.12` for **one** piece a day and `0` for everything else ([policy.ts:389](../../src/planner/policy.ts#L389)). That piece must be short (≤ 30 min) and have no deadline, and the model must have at least 5 outcomes. Every other task is placed purely on the expected fit, so curiosity never risks a deadline.

The LinUCB score is one term in the solver's value. [`place.ts`](../../src/planner/place.ts#L117) adds deadline aim, the cost of moving, day load and the zen rules on top ([scheduler.md](scheduler.md)).

**Speed.** A plan scores thousands of cells (every 30-minute start for 30 days, for each task). [`primeBatch()`](../../src/planner/linucb.ts#L192) computes `X·θ` and `X·A⁻¹` for all cells of a task in one pass and skips zero features. The "after" feature depends on what the solver has already placed, so it is patched in per cell in O(1) by [`ucbAt()`](../../src/planner/linucb.ts#L220): `(x+e)ᵀM(x+e) = q + 2(xᵀM)ⱼ + Mⱼⱼ`.

## 4–5. Outcomes and rewards

[`learn()`](../../src/planner/policy.ts#L781) and [`outcome()`](../../src/planner/policy.ts#L765). Rewards are at [policy.ts:762](../../src/planner/policy.ts#L762):

| You… | Reward | To which hour |
| --- | --- | --- |
| finish it within an hour of its slot, untouched (**kept**, found by `keepSweep`) | +0.25 | the placed hour |
| tick **done** | +0.5 | the placed hour. If you finished more than an hour **early**, the hour you actually did it |
| tick done more than an hour **late** | −0.125 | the placed hour (a small doubt) |
| tick done on a task zen never placed | +0.5 | the hour you did it |
| press **later** | −0.5, up to −1 if within ~30 min of placing | the placed hour |
| **delete** it before it starts | −0.2 | the placed hour |
| **drag** it to another part of the day | −1 spread around the old hour, +0.5 around the new one (weight 3 × a Gaussian, σ 0.75 h) | hour and part arms |
| drag it within the same part (20:00 → 21:00) | −0.5 / +0.5, hour arms only | logistics, not a dislike |

A drag's bias is half weight, so it teaches "this kind, here", not "this hour for everything".

## 6. The update

[`teach()`](../../src/planner/policy.ts#L756) calls [`update()`](../../src/planner/linucb.ts#L115) on the hour arm **and** its part arm:

```
A ← A + w · x xᵀ
b ← b + w · r · x
```

That is all. Nothing is retrained and no gradient is taken. The next plan's `posteriorOf()` inverts the new `A` and the belief has moved.

## A worked example

You often drag "Ôn thi" from 14:00 to 21:00 and tick it there.

1. Each drag adds `r = −1` around 14:00 and `r = +0.5` around 21:00, in the study column, on the hour arms and on the chiều and tối part arms.
2. Each tick at 21:00 adds `r = +0.5` there.
3. The tối part arm rises, so 20:00 and 22:00 start to look better for study too.
4. Next time, `θ·x` for a study slot is higher at 21:00 than at 14:00, and zen places it in the evening. Mặt hồ then says "Bạn là cú đêm".

## The 24-hour kernels

Hours are not 24 unrelated boxes. 20:00 is close to 21:00, and 23:30 is close to 00:30. zen encodes that closeness with Gaussian kernels on a **24-hour circle**: [`cdist`](../../src/planner/features.ts#L16) measures distance around the clock, so midnight never splits a habit in two. A kernel `e^(−d²/2σ²)` turns "how many hours away" into a weight from 1 (same hour) down to about 0 (a few σ away). The width σ is how far one piece of evidence spreads.

![The 24-hour kernels](kernels.svg)

| Kernel | Where | Width | What it spreads |
| --- | --- | --- | --- |
| **Prior day shape** (panel 1) | [linucb.ts:21](../../src/planner/linucb.ts#L21) `curve`, `kindCurve` | σ 3 h for the day, √3 h for kinds | The starting belief of each hour arm, before any evidence: bumps at 10:00 and 16:00, dips at lunch and dinner. Each kind gets its own small bumps (exercise at 7 and 17, errands at 11, finance at 12, self-care at 7 and 21). Evaluated once per arm, on whole hours |
| **Energy** (panel 2, ink) | [features.ts:20](../../src/planner/features.ts#L20) `energy` | σ 3 h | Feature `x[22]`: one bump around your peak hour. The peak is the median of the hours you ticked things in the last 14 days, or 15:00 when there are none ([habits.ts:25](../../src/planner/habits.ts#L25) `peakHour`) |
| **Energy density** (panel 2, koi) | [features.ts:25](../../src/planner/features.ts#L25) `energyFn` | σ 1.5 h, from 5 ticks | Mặt hồ's energy curve ([insights.ts:48](../../src/planner/insights.ts#L48)): a kernel density over every tick, so two good stretches (09:00 and 23:00) are not averaged into 15:00. Panel 2 shows ticks at 23:30 and 00:30 joining across midnight |
| **Similar tasks** (panel 3) | [features.ts:43](../../src/planner/features.ts#L43) `simAt` | σ 1 h | Feature `x[23]`: the rewards of up to 20 alike past titles (cosine > 0.6, [habits.ts:116](../../src/planner/habits.ts#L116) `neighbors`), each weighted by similarity and a 21-day half-life, spread around the hour they happened |
| **Drag** (panel 4) | [policy.ts:747](../../src/planner/policy.ts#L747) `kernel`, `DRAG_SIGMA` | σ 0.75 h, weight × 3 | A drag teaches the neighbouring hour arms too: −1 around where you took the task from, +0.5 around where you put it ([policy.ts:876](../../src/planner/policy.ts#L876)) |
| **Reasons** | [policy.ts:545](../../src/planner/policy.ts#L545) `doneNear`, `likeNear` | a hard ±1 h window | Counts behind lines such as "Mấy lần gần đây…": ticks and alike tasks within an hour of the slot |

Two other "spreads" are easy to confuse with these. The **part arms** (sáng, trưa, chiều, tối) pool evidence across a whole part of the day, which works like a wide, flat kernel ([see above](#2-the-belief-a-b-and-θ)). The **bench personas'** `spread` ([personas.ts:15](../../src/planner/bench/personas.ts#L15)) is part of the *simulated user*, not of zen: how many hours from their preferred hour they still accept a slot ([eval.md](eval.md)).

The curves above are drawn by [`diagrams.py`](diagrams.py) from the same formulas as the code. The example inputs (ticks, neighbours, the drag) are made up.

## Code map

![LinUCB in code](code-linucb.svg)

| # | Open | Look for |
| --- | --- | --- |
| 1 | [policy.ts:48](../../src/planner/policy.ts#L48) `decay` | called at the start of every plan and learn |
| 2 | [linucb.ts:39](../../src/planner/linucb.ts#L39) `coldArms` | the prior each arm fades toward |
| 3 | [linucb.ts:167](../../src/planner/linucb.ts#L167) `posteriorOf` → `prepare` | θ per hour, with the part arms blended in |
| 4 | [features.ts:50](../../src/planner/features.ts#L50) `features` | the 31 numbers |
| 5 | [policy.ts:412](../../src/planner/policy.ts#L412) → [linucb.ts:192](../../src/planner/linucb.ts#L192) `primeBatch` | all cells of one task at once |
| 6 | [linucb.ts:220](../../src/planner/linucb.ts#L220) `ucbAt`, [linucb.ts:176](../../src/planner/linucb.ts#L176) `ucb` | the score formula |
| 7 | [policy.ts:454](../../src/planner/policy.ts#L454) `solve(...)` | where scores become placements |
| 8 | [apply.ts:29](../../src/lib/apply.ts#L29) `stat`, [policy.ts:781](../../src/planner/policy.ts#L781) `learn` | an event in, rewards out |
| 9 | [policy.ts:756](../../src/planner/policy.ts#L756) `teach` → [linucb.ts:115](../../src/planner/linucb.ts#L115) `update` | the two lines that learn |

Constants worth knowing: `ARMS = 24`, `D = 31`, `ALPHA = 0.12`, `LAMBDA = 1`, `N0 = 3` (prior strength on the bias), `HALF_LIFE = 14 days`, `LAMBDA_PART = 0.5`, `LAMBDA_DOW = 200`. Tests: `src/planner/linucb.test.ts`, `posterior.test.ts`, `learn.sim.test.ts`, and the [scheduler bench](eval.md).
