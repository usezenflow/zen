---
name: port
description: "Bring a zenflow change into zen: the steward (LinUCB v9), a backend service, a screen or a component. Use when zenflow changed and zen should follow, or for port from zenflow, sync with zenflow."
---

# port

zen is zenflow running on the phone. `src/steward` is zenflow's `services/bandit` in TypeScript, `src/server` is its NestJS backend without Nest, and `src/app`, `src/components`, `src/hooks`, `src/lib` are its mobile app. zenflow lives at `../zenflow`.

## Steps
1. Find the change: `git -C ../zenflow log --oneline -20 -- <path>`, then `git -C ../zenflow show <sha>`.
2. Map each path:

   | zenflow | zen |
   | --- | --- |
   | `services/bandit/src/` | `src/steward/` |
   | `backend/src/<module>/` | `src/server/<module>/` |
   | `packages/shared/src/` | `src/shared/` |
   | `packages/core/src/` | `src/core/` |
   | `mobile/app/` | `src/app/` |
   | `mobile/{components,hooks,lib,api}/` | `src/{components,hooks,lib,api}/` |

3. Apply the diff file for file. Keep zenflow's names and shapes so the next port is mechanical too.
4. Nest pieces: drop decorators and DI; wire the service in `src/server/index.ts`. Routes go in `Server.core()` or a routes file; handlers already hold `Server.serial`.
5. Steward: change the TypeScript to match the Python. Re-record the fixtures from zenflow's Python: `cd ../zenflow/services/bandit && .venv/bin/python ../../../zen/scripts/steward-parity/gen.py ../../../zen/src/steward/fixtures/parity.json 395`. Then run `CI=1 pnpm vitest run src/steward`. Every recorded plan must match. A mismatch is a port bug, never a fixture edit.
6. Leave zen's own parts alone: the rule reader (`src/zen/lib/nlu`) in place of zenflow's LLM NLU, the DLU fetchers (`src/zen/lib/dlu`), widgets, local notifications, telemetry. Mark zen-only lines with a `zen:` comment.
7. A new metric in zenflow's `evalx/metrics.py`: add it to `sink/src/metrics.ts` with a test.
8. Run the gate (`../review/rubric.md` → Gate).

## Output
The zenflow commits ported, the zen files changed, and anything skipped with why.
