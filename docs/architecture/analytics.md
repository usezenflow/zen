# Analytics

[← Architecture](README.md)

zen measures whether its plans work, the same way zenflow does, without learning anything about you. The phone sends counts and times from its own event log. Titles, notes, places and anything you typed or said never leave it. Settings → Share anonymous usage turns it off (`stats.optOut`).

| # | From → to | What flows |
| --- | --- | --- |
| 1 | Session events → rows | `src/server/telemetry.ts` `rowsOf`: one `created` per task, then `kept`, `moved`, `system_move`, `done`, `deleted`, `edited` |
| 2 | Phone → Worker | `POST /v`, batches of 500, at most every 6 hours, from app open and the background task. The cursor `stats.sentUntil` moves only when every batch lands |
| 3 | Worker → D1 `events` | Each row passes `validateEv`, then `INSERT OR IGNORE`, so a resent batch never double counts |
| 4 | D1 → `/metrics` | zenflow's v9 measures for one time range, cached 5 minutes per range |
| 5 | `/metrics` → `/` | The dashboard page |

## The row

| Field | Meaning |
| --- | --- |
| `install` | A random id per install, not tied to any account |
| `sid` | A random session id |
| `e` | The event |
| `at` | When it happened, in seconds |
| `type`, `src`, `kind` | Task, assignment or exam; who made it; its kind (study, work, …), worked out on the phone |
| `arrival`, `deadline`, `start`, `oldStart`, `dur` | Times in seconds and length in minutes |
| `plan`, `reason` | For a steward move: which plan, and moved, shortened, split, deferred or late |

The worker refuses any key, enum value or ID it does not know, so free text has no field to ride in.

## The measures

From `services/bandit/evalx/metrics.py` in zenflow. Each is worked out per install, then averaged with a 95% bootstrap CI (`sink/src/metrics.ts`).

| Measure | Meaning |
| --- | --- |
| Kept | % of the steward's placements left where it put them. It stands in for fit, which needs the simulator's hidden truth |
| Late | % of placed work that ends after its deadline |
| Urgent late, soon late | Late, among work due within 3 days, or within 3 hours, of arriving |
| Night | % placed outside 07:00 to 23:00 Vietnam time |
| Last day | % ending in its last 24 hours, among work with more than 3 days of room |
| Pace | How far into its window work starts: 0% at arrival, 100% at the deadline |
| Moves per event | Pieces the steward moved per user action |
| Completion | % of past placements marked done |

The page shows 7 days, 30 days, 12 weeks or all time (`/metrics?days=7`, `30`, `84`, anything else is all time). Days start at midnight in Vietnam. An event counts when it happened, and a placement when its planned time ended. Each number is a tile with its icon and its change from the same span just before. Picking a tile charts it, by day up to 30 days and by week after that. Green is wanted, terracotta is not. The icons are the app's (`src/components/palette/icon-paths.ts`). The page also shows tasks by kind and how often each event happened.

It uses plain names, averages and phone counts. The 95% CI is in `/metrics` only. It means nothing below two installs: one gives zero width.

## Deploy

The `events` table is `sink/migrations/0002_events.sql`, added next to the older `rows` table.

```bash
cd sink
npx wrangler d1 migrations apply zen-sink --remote
npm run deploy
```

The app reads the endpoint from `EXPO_PUBLIC_STATS_URL`, falling back to the default worker in `src/hooks/use-campus.ts`.
