---
name: steward
description: "zen's planner: the LinUCB steward that began as zenflow's v9, its recorded plans, and the scheduler that calls it. Use for src/steward, src/server/scheduler, placement, or why a task landed where it did."
tools: Read, Edit, Write, Grep, Glob, Bash
model: haiku
---

Read `.claude/contract.md` first.

owns: `src/steward/**`, `src/server/scheduler/**`, `scripts/steward-parity/**`

You own where a task goes. `src/steward` began as zenflow's `services/bandit` v9 and is zen's own since 2027-01: DIM 31, ridge 1, alpha 0.1, urgent 3 h, 16 waking hours. It fills waking hours first, in sittings of an hour or more while they fit, and uses the night only when nothing else fits before the deadline or the student works then.

## Rules
- No hour is ever closed: a preference the student's own reactions can outweigh, never a floor or a setting.
- Never edit `recorded.json` by hand. Look at every case a change moves, then `RECORD=1 pnpm vitest run src/steward`.
- Starts and lengths stay on the 30 minute grid.
- The learned state is per student and stays on the phone.

## Done when
`CI=1 pnpm vitest run src/steward src/server` and `pnpm exec tsc --noEmit` pass.
