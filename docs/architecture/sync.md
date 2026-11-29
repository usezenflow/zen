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

## Parts

| File | Role |
| --- | --- |
| `src/lib/sync.ts` | Decides which parts are due: the timetable once per term, exams in exam month, the LMS daily, marks when they open, fees monthly. Runs jobs, folds results, pushes notices, reminders and widgets |
| `src/lib/dlu/season.ts` | Term and week math in fixed UTC+7. Looks at the term holding now plus two weeks, so changeovers are seamless |
| `src/lib/queue.ts` | A small job queue on the phone. A failed job retries alone, the same key queued twice is one job, and the queue survives closing the app |
| `src/lib/dlu/creds.ts` | One password per source. A blank one means that source is not connected |
| `src/lib/dlu/client.ts` | Sign-in and fetches. A refused login drops that account's jobs and raises one notice |
| `src/lib/dlu/parse/` | `portal.ts`, `lms.ts` and `student.ts` read payloads. `period-map.ts` turns class periods (tiết) into wall-clock times. `external-key.ts` makes the idempotency keys |
| `src/lib/dlu/materialize.ts` | Turns blocks into tasks. Fixed lectures and exams, assignments with deadlines, exam prep from `planner/prep.ts`, sanitized notes |
| `src/lib/dlu/background.ts` | Registers the periodic task |

## Guarantees

- **Idempotent.** The same item fetched twice is one task, keyed by its external key.
- **Only what was asked is authoritative.** A job that fetched exams never deletes lectures.
- **Disconnect wins.** If you disconnect while a job is fetching, its items do not come back.
- **Fixed means fixed.** Synced lectures and exams are never moved by the scheduler. Prep and assignments are.

Tests: `src/lib/dlu/**/*.spec.ts` with MSW mocks in `test/msw`, and the Maestro flow `e2e/connect.yaml`.
