# Proving ground: simulation, benchmarks, evals

[← Architecture](README.md)

zen has no users to A/B test on yet, so every change to understanding or scheduling is proven offline first. None of this ships in the app. It runs the **real** app code (`plan()`, `learn()`, `read()`, `think()`) against synthetic users, golden answers and recordings, and compares the result against a saved baseline.

![Proving ground](eval.svg)

| # | From → to | What flows |
| --- | --- | --- |
| 1 | Personas → Scheduler bench | A synthetic person's habits: when they wake, when they open the app, which hours they keep, how often they ignore, cram, or delete |
| 2 | Scheduler bench → Scheduler | The real `plan()` at every app open and `learn()` on every reply, for weeks of simulated days |
| 3 | Golden cases → Reader eval | About 1,500 lines of text with the tasks they must read as |
| 4 | Reader eval → Understanding | The real `read()` and `think()` |
| 5 | Word lists and a teacher → Model build | Vietnamese and English vocabularies, and a multilingual e5 model as the teacher |
| 6 | Model build → shipped files | `embed.json` and `heads.json`, the only model files the app loads |
| 7 | Recordings → Speech bench | Clips recorded on the device, with what was said and the task that was meant |
| 8 | Speech bench → Baselines | Scores to compare speech engines and settings |

The scheduler bench and the reader eval both read and write their own baselines in the repo. A change passes only if it is **no worse** than the baseline on the same seeds and cases.

## How to run

```bash
pnpm bench          # scheduler: personas and focus scenarios, rewrites the baseline (BENCH_WRITE=1)
pnpm test           # includes the bench gates and every reader eval spec
pnpm eval           # prints the reader scorecard
pnpm eval:write     # also rewrites src/lib/nlu/reader/eval/golden/baseline.json
```

The model build has its own steps in [`scripts/embed/README.md`](../../scripts/embed/README.md).

## Scheduler bench and simulator

Each persona is a small model of a person ([personas.ts](../../src/planner/bench/personas.ts#L58)): `nightOwl`, `earlyBird`, `dluStudent`, `crammer`, `steady`, `gymRoutine`, `errandBatcher`, `chaotic`. Each has a preferred hour per kind and a `spread`, the hours either side of it where they still keep a slot. It also has when they open the app, how much they can do in a day, their deadline style, and how often they ignore or delete. **Focus scenarios** ([focus.ts](../../src/planner/bench/focus.ts)) start from a neutral person and switch on exactly one trait (doubt, missed blocks, parts of the day, awake window, load, the planning fallacy, lead time, buffers, batching), so a change can be judged on the one thing it targets.

Everything is seeded, so the same seed gives the same life. A change is judged by **paired** per-seed differences against the baseline, not by averages that noise could move.

![Scheduler bench in code](code-bench.svg)

| # | Open | Look for |
| --- | --- | --- |
| 1 | [bench.test.ts](../../src/planner/bench/bench.test.ts) | one test per persona, many seeds; the gate |
| 2 | [bench/sim.ts:37](../../src/planner/bench/sim.ts#L37) `run` | the app's rhythm: the planner runs at each open, the persona replies in between |
| 3 | [rng.ts:2](../../src/planner/bench/rng.ts#L2) `rng` | seeded randomness (mulberry32) |
| 4 | `plan()`, `learn()` | the real scheduler, untouched |
| 5 | [score.ts:7](../../src/planner/bench/score.ts#L7) `keptRate`, [score.ts:38](../../src/planner/bench/score.ts#L38) `score` | kept rate, lates, drags, balance |
| 6 | [stats.ts:21](../../src/planner/bench/stats.ts#L21) `paired`, [stats.ts:36](../../src/planner/bench/stats.ts#L36) `gateFails` | after minus before, per seed, and how much drop fails |
| 7 | `baseline.json`, `focus.baseline.json` | what is being compared against |
| 8 | [focus.test.ts](../../src/planner/bench/focus.test.ts) | the one-trait scenarios through the same `run` |

[`planner/sim.ts`](../../src/planner/sim.ts#L26) is the original one-shot comparison behind the ADR-0001 table (full model 0.58 kept, hour-only LinUCB 0.43, greedy 0.27).

## Reader eval

Golden cases are JSON lines in `src/lib/nlu/reader/eval/golden/`: 952 reader cases, 299 command lines, and 255 probes and blends. Each fixes its own clock, so dates are stable. On top of those: hard real-world texts, texts that must **not** read as dated tasks, accent collisions, and **mutations**, where each golden text is rewritten with typos, OCR glyph errors or ASR mishearings and must still pass.

![Reader eval in code](code-eval.svg)

| # | Open | Look for |
| --- | --- | --- |
| 1 | `eval/golden/*.jsonl` | one case per line: text, clock, expected items |
| 2 | [run.ts:86](../../src/lib/nlu/reader/eval/run.ts#L86) `loadCases`, [run.ts:185](../../src/lib/nlu/reader/eval/run.ts#L185) `runCase` | read one case, compare with [run.ts:110](../../src/lib/nlu/reader/eval/run.ts#L110) `matches` |
| 3 | `golden.spec.ts`, `gate.spec.ts`, `mutate.spec.ts`, `negatives.spec.ts`, `collisions.spec.ts`, `property.spec.ts`, `speed.spec.ts` | what `pnpm test` enforces |
| 4 | [metrics.ts:37](../../src/lib/nlu/reader/eval/metrics.ts#L37) `metrics`, [metrics.ts:83](../../src/lib/nlu/reader/eval/metrics.ts#L83) `scorecard` | pass rates by source and family; the baseline |
| 5 | [hard-score.ts:82](../../src/lib/nlu/reader/eval/hard-score.ts#L82) `scoreResult` | partial credit on hard cases |
| 6 | [mutate.ts:277](../../src/lib/nlu/reader/eval/mutate.ts#L277) `mutate` | the noise families |
| 7 | [cmdscore.ts:85](../../src/lib/nlu/reader/eval/cmdscore.ts#L85) `commandScore` | edits by voice, clean and typo lines |
| 8 | `think()` | the command path under test |

[`mine.ts`](../../src/lib/nlu/reader/eval/mine.ts#L11) turns a dev log into candidate cases (what the app heard, and commands undone within 10 seconds). A person checks them before they join the golden set. The speed gate keeps a 2,000-character run-on sentence under 500 ms.

## Model build and speech bench

The title embedding and the kind classifier are trained offline and shipped as two JSON files. There is no model runtime in the app ([nlu.md](nlu.md)).

![Model build in code](code-embed.svg)

| # | Open | Look for |
| --- | --- | --- |
| 1–2 | [build_vocab.py](../../scripts/embed/build_vocab.py) | 18k folded keys from Viet74K, word frequencies and English lists; one teacher vector per key from multilingual-e5-small |
| 3–4 | [build_model.py](../../scripts/embed/build_model.py) | PCA to 96 dims, SIF weights, int8 rows, a trigram table for unknown words → `embed.json` |
| 5 | [gen.ts](../../scripts/embed/gen.ts), [noise.ts](../../scripts/embed/noise.ts) | training phrasings and noisy variants |
| 6 | [features.ts](../../scripts/embed/features.ts) | titles to vectors with the runtime `embed()`, so training sees exactly what the app sees |
| 7 | [train_heads.py](../../scripts/embed/train_heads.py) | softmax over 31 classes plus none; threshold for ≥ 90% precision → `heads.json` |
| 8 | [stt-bench/score.ts](../../scripts/stt-bench/score.ts) | word errors and whether the right task came out, per speech engine |
