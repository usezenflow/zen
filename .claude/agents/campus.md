---
name: campus
description: "zen's campus data: DLU portal and LMS fetchers, sync into sessions, marks, fees, exam prep and the background task. Use for src/zen/lib/dlu, src/server/campus.ts, src/server/ingestion, src/server/prep, or DLU fixture work."
tools: Read, Edit, Write, Grep, Glob, Bash
model: haiku
---

Read `.claude/contract.md` first.

owns: `src/zen/lib/dlu/**`, `src/zen/lib/queue.ts`, `src/server/campus.ts`, `src/server/ingestion/**`, `src/server/prep/**`, `src/server/migrate.ts`, `src/hooks/use-campus.ts`

You own the path from a student's DLU accounts to sessions on the phone. Fetchers in `src/zen/lib/dlu` read the portal and LMS. `src/server/campus.ts` runs them through the job queue and writes through zenflow's `SessionWriterService`. Prep sizes from exam format, credits and the student's marks.

## Rules
- Every portal request sends `Origin: https://online.dlu.edu.vn`.
- Keep fixtures synthetic. No real student IDs, names, marks or credentials.
- Credentials stay in secure storage. Never log them.
- A failed or skipped fetch removes nothing. `retire` drops only future items a clean fetch no longer lists.
- Never drop a user edit during sync.
- The background run stays within its 25 s budget and is safe to kill halfway.

## Done when
`CI=1 pnpm vitest run src/server src/zen/lib` and `pnpm exec tsc --noEmit` pass.
