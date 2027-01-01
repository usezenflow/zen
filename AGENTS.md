This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

This project uses **pnpm** (`pnpm-lock.yaml`): run `pnpm expo install <package>`, `pnpm exec tsc --noEmit`, `pnpm vitest run`. Never commit a `package-lock.json`.

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## What zen is

zenflow running on the phone, with no server to host. `src/steward` is the LinUCB steward, grown from zenflow's v9 and zen's own since 2027-01, `src/server` its backend over an in-memory store saved to SQLite, and the screens are its mobile app. zen adds the DLU fetchers, the rule reader, widgets and local notifications. Anonymous usage goes to the Cloudflare worker in `sink/`.

Invariants:
- `src/steward` places every recorded request in `src/steward/fixtures/recorded.json` as before. A change that moves some is looked at case by case, then recorded again (`RECORD=1 pnpm vitest run src/steward`).
- No text the student wrote leaves the phone. Telemetry rows pass `sink/src/metrics.ts` → `validateEv`.
- Every DLU portal request sends `Origin: https://online.dlu.edu.vn`.
- Route handlers hold `Server.serial`. Never take it again inside one.

## Skills and agents

Skills in `.claude/skills`, agents in `.claude/agents`, the agent contract in `.claude/contract.md`.

| Skill | Does |
| --- | --- |
| `implement` | Build or fix to the rubric, tests first, gate green |
| `review` | Gate, then one `zen-reviewer` per dimension in `review/rubric.md` |
| `commit` | Focused Conventional Commits from explicit paths |
| `pr` | Open a PR with `gh`, after asking |
| `release` | Class the change, write the changelog entry, bump the version |
| `docs` | Write or tighten docs and ADRs |
| `copy` | App strings in EN and VI, and prose without machine tells |
| `humanizer` | Rewrite prose that still sounds generated |
| `port` | Bring a zenflow change into zen |

| Agent | Owns |
| --- | --- |
| `steward` | `src/steward`, `src/server/scheduler` |
| `campus` | DLU and LMS fetchers, sync, prep, background task |
| `app` | Screens, components, hooks, widgets, reader |
| `sink` | Telemetry and the Cloudflare worker |
| `zen-reviewer` | Read-only, one rubric dimension per run |
