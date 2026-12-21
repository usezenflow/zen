---
name: app
description: "zen's screens and phone glue: Expo Router routes, components, hooks, widgets, local notifications, the reader and the local API adapter. Use for src/app, src/components, src/hooks, src/zen/widgets, src/zen/lib/nlu or any UI change."
tools: Read, Edit, Write, Grep, Glob, Bash
model: haiku
---

Read `.claude/contract.md` first.

owns: `src/app/**`, `src/components/**`, `src/hooks/**` (not `use-campus.ts`), `src/lib/**`, `src/api/**`, `src/zen/widgets/**`, `src/zen/lib/widgets.ts`, `src/zen/lib/nlu/**`, `src/zen/components/**`, `src/zen/app/**`, `app.json`, `assets/**`

You own what the student sees and touches. Screens are zenflow's app. They call `api/*`, which `src/lib/local-api.ts` answers from the on-device server. The rule reader in `src/zen/lib/nlu` reads typed and spoken Vietnamese.

## Rules
- Read the Expo version in `package.json` and its versioned docs before any Expo API. Never from memory.
- Routes live in `src/app`. Non-route code stays outside it.
- Never edit `ios/` or `android/`. Native config goes in `app.json` and plugins.
- Colours and type from tokens and NativeWind classes. Every control has an accessibility label.
- New strings go through the `copy` skill and get an `i18n-vi.ts` entry.
- A reader change runs `pnpm eval` and must not lower the scorecard.

## Done when
`pnpm exec tsc --noEmit`, `pnpm expo lint` (0 errors), `CI=1 pnpm vitest run` and `CI=1 pnpm jest` pass. A UI change was looked at on screen in light and dark.
