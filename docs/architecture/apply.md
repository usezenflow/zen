# Apply

[← Architecture](README.md)

Every change goes through one door. A swipe, a voice line, a drag, a widget tap, a sync: each becomes a call into `apply.ts`. Inside, it runs as one **transaction**, one at a time, as one undo group:

1. load the tasks and the model,
2. run the change (`act`) and log events,
3. teach the scheduler and the NLU memory from those events,
4. replan, rippling only as far as needed,
5. save, then refresh widgets and reminders,
6. say what happened.

`apply.ts` is large (about 1,300 lines) because it is where policy meets the real world: holds, pins, missed blocks, series. Read it by following the numbers.

![Apply in code](code-apply.svg)

| # | Open | Look for |
| --- | --- | --- |
| 1 | [apply.ts:792](../../src/lib/apply.ts#L792) `apply`, [apply.ts:855](../../src/lib/apply.ts#L855) `swipeDone` | the entry points screens and widgets call |
| 2 | [index.tsx:560](../../src/app/index.tsx#L560) | `think()` output handed to `apply` |
| 3 | [apply.ts:523](../../src/lib/apply.ts#L523) `transact` → [apply.ts:548](../../src/lib/apply.ts#L548) `transactRun` | the transaction skeleton. Start reading here |
| 4 | [apply.ts:324](../../src/lib/apply.ts#L324) `act` | create, edit, done, delete, move. The hand-edit branch at [apply.ts:453](../../src/lib/apply.ts#L453) teaches the NLU |
| 5 | [apply.ts:29](../../src/lib/apply.ts#L29) `stat`, then `learn` | every event teaches the scheduler and queues a stats row |
| 6 | [apply.ts:508](../../src/lib/apply.ts#L508) `rippleScope`, then `runPlan` → `plan()` | how far a change ripples ([scheduler.md](scheduler.md)) |
| 7 | [apply.ts:722](../../src/lib/apply.ts#L722) `store.putTasks` … `saveModel` | persist only what changed. The model (~500 KB) is written only if it learned something |
| 8 | [reasons.ts:68](../../src/lib/reasons.ts#L68) `reasonText`, `narration` | the words zen shows while and after it plans |

Other entry points: [apply.ts:975](../../src/lib/apply.ts#L975) `ingest` (sync), [apply.ts:966](../../src/lib/apply.ts#L966) `replan` (timetable changes), [apply.ts:1151](../../src/lib/apply.ts#L1151) `keepSweep` (marks untouched, finished slots as **kept**).

Tests: `src/lib/apply.test.ts` (the largest test file), `rebalance.test.ts`, `replan.grid.test.ts`.
