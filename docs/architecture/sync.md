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
| 9 | Client → Parsers | Raw payloads, marked with what was asked, so an item that was not asked for is never read as deleted |
| 10 | Parsers → Sync writes | Calendar blocks with external keys |
| 11 | Sync writes → Local store | Upserts, moves and deletes, then prep and assignment plans around the new fixed time |
| 12 | Sync writes → Notices | A digest of what changed: new exam, class moved, class cancelled, marks out |

## Code

![Calendar sync in code](code-sync.svg)

| # | Open | Look for |
| --- | --- | --- |
| 1 | [use-campus.ts](../../src/hooks/use-campus.ts) `useCampus`, [campus.ts](../../src/server/campus.ts) `onForeground`, `inBackground`, `syncNow` | start here: what wakes sync |
| 2 | [background.ts](../../src/zen/lib/dlu/background.ts) `registerBackgroundSync` | the same code, run by the OS |
| 3 | [campus.ts](../../src/server/campus.ts) `schedule`, `refresh`, `jobsFor` | which parts are due: the whole timetable and the LMS daily (the next five weeks at every refresh), exams in exam months, marks, fees |
| 4 | [season.ts](../../src/zen/lib/dlu/season.ts) `resolveTerm`, `termNow` | term math in fixed UTC+7 |
| 5 | [queue.ts](../../src/zen/lib/queue.ts) `enqueue`, `work` | one job at a time, retries alone, dedups, survives restarts |
| 6 | [campus.ts](../../src/server/campus.ts) `run`, `drain` | one job: fetch, write, fold into the digest |
| 7 | [creds.ts](../../src/zen/lib/dlu/creds.ts) `loadCreds` | one password per source |
| 8 | [client.ts](../../src/zen/lib/dlu/client.ts) `fetchWeek`, `fetchExams`, `fetchLms`, `withPortal` | sign in and fetch |
| 9 | [portal.ts](../../src/zen/lib/dlu/parse/portal.ts) `parseTimetable`, [lms.ts](../../src/zen/lib/dlu/parse/lms.ts) `parseMonthlyView`, [student.ts](../../src/zen/lib/dlu/parse/student.ts) `parseMarks`, `period-map.ts`, `external-key.ts` | payloads to blocks |
| 10 | [campus.ts](../../src/server/campus.ts) `rekeyMoved`, `tickSubmitted`, `retire`, [session-writer.service.ts](../../src/server/ingestion/session-writer.service.ts) `upsertAll` | blocks to sessions, keeping your edits |
| 11 | [sync-digest.ts](../../src/server/ingestion/core/sync-digest.ts) `digestNotifications` | what changed, as notices |

## Guarantees

- **Idempotent.** The same item fetched twice is one task, keyed by its external key. A class or exam that comes back under another key takes over its old row.
- **Only what was asked is authoritative.** A job that fetched exams never deletes lectures.
- **Gone at school, gone here.** An item missing from a clean answer is deleted with its prep or plan. A missing assignment is looked for in the next months first, in case its due date moved.
- **Handed in is done.** Every open sitting of an assignment is ticked off once its own LMS page says it is handed in, up to a week after its due date when that was last month.
- **Closing the app loses nothing.** Each job is saved before it leaves the queue, and the changes not told yet are told by the next sync.
- **Disconnect wins.** If you disconnect while a job is fetching, its items do not come back.
- **Fixed means fixed.** Synced lectures and exams are never moved by the scheduler. Prep and assignments are.

Tests: `src/server/campus.test.ts` and `src/zen/lib/dlu/**/*.spec.ts` with MSW mocks in `test/msw`, and the Maestro flow `e2e/connect.yaml`.
