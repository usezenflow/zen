# Review rubric

The definition of done for every change. `implement` codes to it; `review` checks it.
Item ids are stable: cite them in findings. Each item passes, fails, or is `n/a` with a reason.

## Gate (always first)

Run each command the diff triggers. Pass means exit code 0. Paste the last 5 lines of each.

| Id | Runs when the diff touches | Command |
| --- | --- | --- |
| G1 | any TypeScript | `pnpm exec tsc --noEmit` |
| G2 | any TypeScript | `pnpm expo lint` (0 errors) |
| G3 | `src/` | `CI=1 pnpm vitest run` |
| G4 | `src/app`, `src/components`, `src/hooks` | `CI=1 pnpm jest` |
| G5 | `sink/` | `cd sink && npx vitest run` |
| G6 | `src/zen/lib/nlu/` | `pnpm eval` |
| G7 | native config: `app.json`, plugins, a dependency | `pnpm exec expo export --platform android` |

A gate failure ends the review: verdict "changes requested".

## Choosing dimensions

| Dimension | Trigger |
| --- | --- |
| ARCH | `src/server`, `src/steward`, `src/shared`, `src/lib/local-api.ts`, `sink/` |
| CODE | any source file |
| TEST | any source or spec file |
| PRIV | `src/server/telemetry.ts`, `sink/`, `src/zen/lib/dlu/`, anything that calls `fetch` |
| CONC | `src/server`, `src/zen/lib/queue.ts`, background tasks, async UI state |
| UI | `src/app`, `src/components`, `src/zen/widgets` |
| COPY | any user-facing string, `src/lib/i18n-vi.ts`, `src/shared/notification.ts` |
| DOCS | behaviour, routes, metrics, config, conventions |

## ARCH: architecture
- ARCH1. The app talks to its server only through `api/*` and `localAdapter`. No screen imports `src/server` directly, except settings reading telemetry opt-out.
- ARCH2. `src/steward` is zen's own, no longer equal to zenflow's Python. `CI=1 pnpm vitest run src/steward` passes its 390 recorded plans. A change that re-records them says which cases moved and why, and has a test of its own in `plan.test.ts`.
- ARCH3. `src/server` keeps zenflow's service shapes, so a zenflow change ports file for file. zen-only code is marked `zen:` in a one-line comment.
- ARCH4. Starts and lengths sit on the 30 minute grid; synced fixed times snap to 15.
- ARCH5. A repeat is rows, one per occurrence.
- ARCH6. No path writes a null `scheduledStartTime` on a live TASK.
- ARCH7. Both sides of each seam change together: telemetry rows and `sink/src/metrics.ts` validation; a D1 table and a new file in `sink/migrations/`.

## CODE: clean code
- CODE1. No magic values. Reuse named constants.
- CODE2. A function does one thing, in about 40 lines and 3 levels of nesting.
- CODE3. No abstraction with one caller, no code for later, no dead or commented-out code.
- CODE4. No duplicated logic: grep for the helper before writing one.
- CODE5. Errors are handled where they can be acted on. No empty `catch` on a path that can lose data.
- CODE6. No `any`, and no `as` on external data without a parse first.
- CODE7. Comments say why, in one line. A known limit is `shortcut: <limit>, <when to upgrade>`.

## TEST: tests
- TEST1. Each test names the behaviour it guards in its title.
- TEST2. Cases cover the rule's boundaries: 72 h and 3 h windows, day edges in Vietnam time, empty and failed fetches.
- TEST3. No test passes by construction (asserting a mock's return).
- TEST4. Removing the guarded line makes the test fail.
- TEST5. No timing tests in CI. An explicit timeout is `process.env.CI ? 0 : N`.

## PRIV: privacy
- PRIV1. No text the student wrote leaves the phone: no title, note, location or reader input. Telemetry rows pass `validateEv`.
- PRIV2. DLU and LMS credentials stay in secure storage. Never in logs, errors, fixtures, kv or telemetry.
- PRIV3. No real student data (IDs, names, marks) in fixtures, tests or docs.
- PRIV4. A new network host is named in the PR and the README.
- PRIV5. A D1 change is a new additive migration. Nothing runs `wrangler d1 execute` against remote without the owner's yes.

## CONC: concurrency
- CONC1. Route handlers already hold `Server.serial`. Never take it again inside one.
- CONC2. Sync, migration and background runs are idempotent: a rerun converges to the same rows.
- CONC3. The background task finishes within its 25 s budget and survives being killed halfway.
- CONC4. Async UI results check the screen is still current before setting state.

## UI
- UI1. Colours, radii and type come from tokens and NativeWind classes, never literals.
- UI2. Each screen shows empty, loading, error, offline and dark states.
- UI3. Every control has an accessibility label and a 44 pt target.
- UI4. Widgets render from `src/zen/widgets/build.ts` and refresh after each write.

## COPY
- COPY1. Run the `copy` skill on new strings.
- COPY2. Every new English string has its `i18n-vi.ts` entry; the i18n spec passes.

## DOCS
- DOCS1. The matching README, `docs/` page or ADR is updated.
- DOCS2. Docs state current behaviour, with no wording that contrasts it with removed behaviour.

## Reviewer output

```
| Id | Result | Evidence | Failure scenario |
| CODE1 | fail | src/server/x.ts:42 `* 30` | grid change leaves this unchanged |
| CODE2 | pass | | |
```

A `fail` needs `path:line` and a failure scenario. `n/a` needs a reason.
