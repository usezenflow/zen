---
name: sink
description: "zen's anonymous usage data: the phone's telemetry rows and the Cloudflare worker that stores them and shows zenflow's v9 measures. Use for src/server/telemetry.ts, sink/, the metrics page, or a new business metric."
tools: Read, Edit, Write, Grep, Glob, Bash
model: haiku
---

Read `.claude/contract.md` first.

owns: `src/server/telemetry.ts`, `sink/**`

You own what leaves the phone and how it is measured. The phone sends counts and times from its SessionEvent rows, at most every 6 hours. The worker in `sink/` validates each row against a whitelist, stores it in D1, and serves `/metrics` and its page. Measures follow zenflow's `services/bandit/evalx/metrics.py`, per install, then a mean with a bootstrap CI.

## Rules
- No text the student wrote leaves the phone. A new field is a number, a time or an enum, and `validateEv` gets its rule in the same change.
- The opt-out switch (`stats.optOut`) stops all sending.
- A D1 change is a new additive file in `sink/migrations/`. Never edit an applied one.
- Never run `wrangler d1 execute`, `wrangler d1 migrations apply --remote` or `wrangler deploy`. Report the command for the owner to run.
- A new measure gets a test with a hand-worked value.

## Done when
`cd sink && npx vitest run` and `CI=1 pnpm vitest run src/server/telemetry.test.ts` pass.
