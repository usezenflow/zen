# Calendar sync

[← Architecture](README.md)

Fixed commitments come in from outside and stay put; zen plans everything else around them. The first connector reads the Đà Lạt University portal and its Moodle LMS: timetable, exams, assignments, marks and fees. It is one optional slice. zen works fully without it, and a new source plugs in at the client and parser layer.

Everything runs on the phone. There is no server between zen and the school.

![Calendar sync](sync.svg)

| # | From → to | What flows |
| --- | --- | --- |
| 1 | Screens → Sync scheduler | Connect an account, sync a part now |
| 2 | Background task → Sync scheduler | A periodic wake-up (`expo-background-task`), when the OS chooses |
| 3 | Sync scheduler → Job queue | The parts that are due |
| 4 | Job queue → Client | One job at a time |
| 5 | Client → Credentials | Load the login for that source |
| 6 | Credentials → Secure store | Keychain or Keystore. Readable after the first unlock, so a locked phone can still sync |
| 7 | Client → Portal API | Week timetable, exams, student info, marks, fees |
| 8 | Client → Moodle LMS | The calendar month view: assignments and deadlines |
| 9 | Client → Parsers | Raw payloads, marked with what was asked, so a missing item is never read as deleted |
| 10 | Parsers → Materialize | Calendar blocks with stable external keys |
| 11 | Materialize → Apply | Upserts and deletes through `ingest()`, then a replan around the new fixed time |
| 12 | Materialize → Notices | A digest of what changed: new exam, room moved, class cancelled, marks out |

## Code

![Calendar sync in code](code-sync.svg)

| # | Open | Look for |
| --- | --- | --- |
| 1 | [sync.ts:331](../../src/lib/sync.ts#L331) `onForeground`, [sync.ts:314](../../src/lib/sync.ts#L314) `onTick`, [sync.ts:254](../../src/lib/sync.ts#L254) `connect` | start here: what wakes sync |
| 2 | [background.ts:12](../../src/lib/dlu/background.ts#L12) `registerBackgroundSync` | the same code, run by the OS |
| 3 | [sync.ts:111](../../src/lib/sync.ts#L111) `schedule`, [sync.ts:96](../../src/lib/sync.ts#L96) `jobsFor` | which parts are due: timetable per term, exams in exam month, LMS daily, marks, fees |
| 4 | [season.ts:25](../../src/lib/dlu/season.ts#L25) `resolveTerm` | term math in fixed UTC+7 |
| 5 | [queue.ts:30](../../src/lib/queue.ts#L30) `enqueue`, [queue.ts:50](../../src/lib/queue.ts#L50) `work` | one job at a time, retries alone, dedups, survives restarts |
| 6 | [sync.ts:137](../../src/lib/sync.ts#L137) `run` | one job: fetch, materialize, fold into the digest |
| 7 | [creds.ts:28](../../src/lib/dlu/creds.ts#L28) `loadCreds` | one password per source |
| 8 | [client.ts:242](../../src/lib/dlu/client.ts#L242) `fetchWeek`, [client.ts:264](../../src/lib/dlu/client.ts#L264) `fetchLms`, [client.ts:107](../../src/lib/dlu/client.ts#L107) `withPortal` | sign in and fetch |
| 9 | [portal.ts:184](../../src/lib/dlu/parse/portal.ts#L184) `parseTimetable`, [lms.ts:195](../../src/lib/dlu/parse/lms.ts#L195) `parseMonthlyView`, [student.ts:134](../../src/lib/dlu/parse/student.ts#L134) `parseMarks`, `period-map.ts`, `external-key.ts` | payloads to blocks |
| 10 | [materialize.ts:115](../../src/lib/dlu/materialize.ts#L115) `materialize`, [materialize.ts:84](../../src/lib/dlu/materialize.ts#L84) `digestNotices` | blocks to tasks, keeping your edits |
| 11 | [apply.ts:975](../../src/lib/apply.ts#L975) `ingest` | into the one door, then a replan |

## Guarantees

- **Idempotent.** The same item fetched twice is one task, keyed by its external key.
- **Only what was asked is authoritative.** A job that fetched exams never deletes lectures.
- **Disconnect wins.** If you disconnect while a job is fetching, its items do not come back.
- **Fixed means fixed.** Synced lectures and exams are never moved by the scheduler. Prep and assignments are.

Tests: `src/lib/dlu/**/*.spec.ts` with MSW mocks in `test/msw`, and the Maestro flow `e2e/connect.yaml`.
