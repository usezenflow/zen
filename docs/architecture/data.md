# Data (ERD)

[← Architecture](README.md)

Everything you create lives in one SQLite file on the phone, `zen.db`. It has four tables. Two of them hold whole JSON documents (the planner model and the NLU memory) instead of many small tables, because they are read and written as one piece. The only data that leaves the phone is the anonymous stats rows.

![ERD](erd.svg)

## Tables on the phone

Opened in [`store.ts:34`](../../src/lib/store.ts#L34). WAL mode.

| Table | Key | Holds |
| --- | --- | --- |
| `tasks` | `id` | One row per task, sitting, prep or synced block. The hot columns are real columns (`title`, `vec`, `kind`, `effort`, `deadline`, `notBefore`, `rrule`, `start`, `end`, `doneAt`); everything else on [`Task`](../../src/lib/types.ts#L7) goes into `meta` as JSON |
| `events` | `id` | The history: `placed`, `kept`, `done`, `drag`, `later`, `delete`, `edit`, each with `taskId` and `at`. `data` holds a drag's times or a placement's arm and context |
| `model` | `key = 'planner'` | The planner [`Model`](../../src/planner/model.ts) as one JSON document, about 500 KB |
| `kv` | `key` | Small named values. `nlu.learn` is the NLU memory; `stats.queue` and `stats.install` belong to analytics; `sync.*`, `marks`, `fees.*` to calendar sync; `moves`, `warn`, `zen.rules`, `areas`, `theme` and others to the app |

## Relationships

| From | To | Cardinality | How |
| --- | --- | --- | --- |
| `tasks` | `events` | 1 to many | `events.taskId` |
| `tasks` | `tasks` | 1 to many | `meta.parentId`: the sittings of a split task. `meta.forId`: the prep tasks of an exam. `meta.after`: tasks this one waits for |
| `tasks` | `Model.placed` | 1 to 0..1 | `placed[taskId]` keeps the arm, context `x`, start and reasons of zen's last placement, for learning later |
| `tasks` | `NluLearned.samples` | 1 to many | each sample keeps the `taskId` it was learned from, so re-teaching replaces instead of double counting |
| `model` | `Model` | 1 to 1 | the JSON in `model.json` |
| `kv` | `NluLearned` | 1 to 1 | the JSON in `kv['nlu.learn']` |
| `kv['stats.queue']` | `rows` (D1) | many to many | queued rows are sent every 6 hours; `UNIQUE(install, at, policy, arm, kind)` makes a resend harmless |

## Inside the documents

**`Model`** ([model.ts:11](../../src/planner/model.ts#L11)): `arms[24]` and `parts[4]` are the LinUCB evidence ([linucb.md](linucb.md)). `placed` maps task ids to their last placement. `hist` and `efforts` remember alike titles and how long they really took. `doneHours`, `moved` and `left` record where you work. `slip`, `lead` and `afterClass` are habits. `rules` and `hyps` are what you told zen, or what it is guessing.

**`NluLearned`** ([learn.ts:67](../../src/lib/nlu/learn.ts#L67)): `lex` holds word-to-word rules from your title fixes, and `rejected` holds reader repairs you undid. `dur`, `due` and `dueGate` are ridge arms for length and deadline, and `locs` holds one arm per place. `samples` are up to 160 recent tasks with their vectors, used to find alike ones ([nlu.md](nlu.md#how-it-learns-from-you)).

## Outside zen.db

- **Secure store** (Keychain on iOS, Keystore on Android): the optional campus login and its tokens ([creds.ts](../../src/lib/dlu/creds.ts)). Never in `zen.db` and never in a backup export.
- **D1 `rows`** ([schema.sql](../../sink/schema.sql)): the anonymous stats, described in [analytics.md](analytics.md).

## Migrations

There is no migration table. The schema is `CREATE TABLE IF NOT EXISTS`, new task fields go into `meta`, and the JSON documents carry their own versions. [`migrateModel`](../../src/planner/model.ts#L73) and [`fitArms`](../../src/planner/linucb.ts#L85) widen an old model when a feature is added. [`migrateVecs`](../../src/lib/store.ts#L12) re-embeds stored vectors when the embedding changes.
