---
name: implement
description: "Implement a zen change: a feature, a fix, or a plan step. Tests first, code to the review rubric, gate green. Use when asked to build, fix, add or implement something in zen."
---

# implement

## Input
A request, an issue number (`gh issue view <n>`), or a plan step.

## Steps
1. Restate the goal and the smallest change that meets it, in two lines.
2. List every place the change must reach: callers (`grep -rn <symbol> src`), tests, fixtures, `i18n-vi.ts`, docs. That list is the scope. Nothing outside it.
3. Pick the owner of each file from `.claude/agents/` (`steward`, `campus`, `app`, `sink`). Work over several owners: do it yourself, or brief one agent per owner in parallel.
4. Write the test that proves the behaviour. Run it and see it fail for the expected reason.
5. Write the code to `../review/rubric.md` (CODE, plus each dimension the change triggers). Before writing a helper, grep for one.
6. Expo or React Native API: read the version in `package.json`, then the matching docs at `https://docs.expo.dev/versions/v<major>.0.0/`. Never write an Expo API from memory.
7. Run the gate (rubric → Gate) for the touched areas. Rerun the failing spec until it passes, then the gate once.
8. UI change: run the app (`run` skill or `pnpm expo start`) and look at the screen in light and dark.
9. New user-facing string: run the `copy` skill.
10. Hand the diff to the `review` skill.

## Rules
- Lazy about the solution, never about the change: finish the callers, tests and fixtures it breaks.
- Delete before adding. Reuse what zen or zenflow already has.
- A change in `src/steward` compares the recorded plans before and after, then records them again (`RECORD=1 pnpm vitest run src/steward`).
- Never touch `ios/` or `android/`. Native behaviour goes in `app.json` and config plugins.
- Install with `pnpm expo install <pkg>`. No `package-lock.json`.

## Done when
- The new test passes and fails without the change.
- The gate is green, with raw output.
- UI changes were looked at on screen.

## Output
Changed files, the test that proves it, gate commands with their last lines, and anything left open.
