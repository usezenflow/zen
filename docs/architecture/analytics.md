# Analytics

[← Architecture](README.md)

zen measures whether its placements work without learning anything about you. The phone sends one kind of row: which policy placed a task, at which hour, in what numeric context, and whether you kept it. Titles, text and vectors of text never leave the device. You can switch sharing off in Settings (`stats.setOptOut`).

![Analytics](analytics.svg)

| # | From → to | What flows |
| --- | --- | --- |
| 1 | Apply → Stats client | Every placement outcome: done, moved away from, missed |
| 2 | Stats client → Local store | Rows queue in the key-value store. Undoing a change drops its rows |
| 3 | Stats client → Ingest | `POST /e`, a batch, at most once a day, when the app comes to the foreground |
| 4 | Ingest → rows | `INSERT OR IGNORE`, so a resent batch never double counts |
| 5 | rows → Stats | Up to 200k recent rows |
| 6 | Dashboard → Stats | `GET /stats` as JSON |
| 7 | Author → Dashboard | Reads the experiment |
| 8 | rows → Export | All rows as NDJSON |
| 9 | Author → Export | Offline replay to tune the scheduler |

## The row

`sink/schema.sql`:

| Column | Meaning |
| --- | --- |
| `install` | A random id per install, not tied to any account |
| `at` | When the outcome happened |
| `policy` | Which policy placed it (`linucb` today) |
| `arm` | The hour arm chosen |
| `x` | The numeric context vector |
| `theta` | The arm's weights, when sent |
| `reward` | The outcome |
| `kind` | The task kind (study, errand, …), never its title |
| `zero_edit` | Kept exactly as placed |

## The sink

- `sink/src/index.ts`: a Cloudflare Worker. `POST /e` rejects bodies over 1 MB and validates every row (`core.ts`). `GET /stats` aggregates with percentile bootstrap confidence intervals and caches the result for 5 minutes per edge.
- `sink/src/page.ts`: one static dashboard page. Inline SVG drawn with `currentColor`, so it works in light and dark.
- `sink/export.ts`: `npm run export > rows.ndjson` for offline replay.

Deploy:

```bash
cd sink
npx wrangler d1 create zen-sink   # put the id in wrangler.toml
npx wrangler d1 execute zen-sink --file schema.sql
npm run deploy
```

The app reads the endpoint from `EXPO_PUBLIC_STATS_URL`, falling back to the default worker in `src/lib/sync.ts`.

## Code

![Analytics in code](code-analytics.svg)

| # | Open | Look for |
| --- | --- | --- |
| 1 | [apply.ts:29](../../src/lib/apply.ts#L29) `stat` | every outcome becomes a row |
| 2 | [settings.tsx:473](../../src/app/settings.tsx#L473) | the stats switch → `setOptOut` |
| 3 | [stats.ts:36](../../src/lib/stats.ts#L36) `record`, [stats.ts:19](../../src/lib/stats.ts#L19) `installId` | queue a row in `kv['stats.queue']`; undo drops it |
| 4 | [sync.ts:352](../../src/lib/sync.ts#L352) `stats.flush` | at most once a day, on foreground |
| 5 | [index.ts:19](../../sink/src/index.ts#L19) `fetch` | the Worker: `POST /e`, `GET /stats`, `GET /` |
| 6 | [core.ts:30](../../sink/src/core.ts#L30) `validateBatch`, [core.ts:76](../../sink/src/core.ts#L76) `aggregate`, [core.ts:56](../../sink/src/core.ts#L56) `bootstrapCI` | pure logic, tested in `core.test.ts` |
| 7 | D1 `rows` | [schema.sql](../../sink/schema.sql) |
| 8 | [page.ts:2](../../sink/src/page.ts#L2) `page` | the dashboard |
| 9 | [export.ts](../../sink/export.ts) | NDJSON for offline replay |
