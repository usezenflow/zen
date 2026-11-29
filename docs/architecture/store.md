# Store

[← Architecture](README.md)

One SQLite file, `zen.db`, behind about 200 lines. Tasks are cached in memory after the first read; every task write refreshes widgets and reminders. The schema and relationships are on [data.md](data.md).

![Store in code](code-store.svg)

| # | Open | Look for |
| --- | --- | --- |
| 1 | callers | `apply`, `sync`, `reminders`, `widgets` and `stats` all import `store` |
| 2 | [store.ts:33](../../src/lib/store.ts#L33) `open` | one lazy handle; the four `CREATE TABLE` lines; a failed open is not cached |
| 3 | [store.ts:84](../../src/lib/store.ts#L84) `allTasks`, [store.ts:95](../../src/lib/store.ts#L95) `putTasks` | hot columns plus `meta` JSON (`toRow`, `fromRow`), the cache |
| 4 | [store.ts:121](../../src/lib/store.ts#L121) `allEvents`, [store.ts:117](../../src/lib/store.ts#L117) `keptPlaced` | the history |
| 5 | [store.ts:148](../../src/lib/store.ts#L148) `loadModel`, [store.ts:156](../../src/lib/store.ts#L156) `saveModel` | the planner JSON |
| 6 | [store.ts:161](../../src/lib/store.ts#L161) `kvGet`, `kvSet` | small named values |
| 7 | [store.ts:170](../../src/lib/store.ts#L170) `exportAll`, `importAll`, `resetAll` | backup and restore. Credentials are never included |

[store.ts:12](../../src/lib/store.ts#L12) `migrateVecs` re-embeds stored title vectors once when the embedding version changes, so no comparison ever mixes two embeddings.

Tests: `src/lib/store.test.ts`.
