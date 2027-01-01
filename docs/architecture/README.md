# Architecture

zen is one phone app that does all of its own thinking, plus a tiny anonymous stats sink. These pages walk the system from the outside in using the [C4 model](https://c4model.com), then zoom into the parts that matter most.

Each level answers a different question:

| Level | Question | Where |
| --- | --- | --- |
| 1 · Context | What does zen talk to? | [below](#1-system-context) |
| 2 · Containers | What runs where? | [below](#2-containers) |
| 3 · Components | What are the big parts, and how do they connect? | [below](#3-components-of-the-mobile-app), then one page per core part |
| 4 · Code | Which file and function do I open, in what order? | a code map with a numbered reading path at the end of every part's page |

| Part | Level 3 | Level 4 code map |
| --- | --- | --- |
| [Screens](screens.md) | below | `src/app`, `src/components` |
| [Capture](capture.md) | below | voice, share, OCR, PDF |
| [Understanding](nlu.md) | reader stages, learning | the reader, and how it learns from you |
| [Apply](apply.md) | below | the transaction |
| [Scheduler](scheduler.md) | placement and learning | the planner |
| [LinUCB](linucb.md) | the 31 numbers, the score, the learning | inference and update |
| [Store](store.md) | below | SQLite access |
| [Data (ERD)](data.md) | tables and JSON documents | |
| [Calendar sync](sync.md) | the DLU connector | jobs, client, parsers |
| [Outputs](outputs.md) | below | reminders, widgets |
| [Analytics](analytics.md) | phone to Cloudflare | stats client and sink |
| [Proving ground](eval.md) | simulation, benchmarks, evals | bench, reader eval, model build |

**New to the codebase?** Read this page, then [apply.md](apply.md) (the one door every change goes through), then [scheduler.md](scheduler.md) and [linucb.md](linucb.md), then [nlu.md](nlu.md). Open each code map's files in the order of its numbers.

How to read the diagrams: a koi-outlined box is a core part (start there), an ink-outlined box is part of zen, and a dashed grey box is outside the part being shown. Each numbered arrow is explained in the table under its diagram. On code maps, the numbers are a reading order.

## 1. System context

![System context](context.svg)

| # | From → to | What flows |
| --- | --- | --- |
| 1 | You → zen | Hold to speak, type, share, swipe |
| 2 | zen → Speech recognizer | Audio in, words out (`expo-speech-recognition`) |
| 3 | zen → Calendars and LMS | Pulls the timetable, exams and deadlines. Optional |
| 4 | zen → Phone OS | Reminders and widget timelines out, shared text, links, images and PDFs in |
| 5 | zen → GitHub Releases | Checks `usezenflow/zen` for a newer build |

## 2. Containers

![Containers](containers.svg)

| # | From → to | What flows |
| --- | --- | --- |
| 1 | You → Mobile app | Every gesture |
| 2 | Mobile app → Widgets | Timelines through `expo-widgets`. The Today widget can mark a task done |
| 3 | Mobile app → Speech recognizer | Audio, interim and final words |
| 4 | Mobile app → GitHub Releases | Update check and release notes |
| 5 | Mobile app → Local store | Every read and write (`src/lib/store.ts`) |
| 6 | Mobile app → Secure store | The optional campus login only (`src/lib/dlu/creds.ts`) |
| 7 | Background sync → Mobile app | Wakes the same sync code the foreground runs |
| 8 | Background sync → Calendars and LMS | HTTPS fetches |
| 9 | Mobile app → Stats sink | Anonymous rows, at most every 6 hours |
| 10 | Stats sink → Stats DB | Inserts into D1 |

There is no backend for user data and no login. Decision: [ADR-0001](../adr/0001-local-first.md).

## 3. Components of the mobile app

![Components](components.svg)

Every change goes through **Apply**, whatever its source. That rule keeps the rest simple: screens, voice, share, widgets and sync all hand Apply a task or a patch. Apply replans, records the outcome for learning, writes the store, and returns the words zen will say.

| # | From → to | What flows |
| --- | --- | --- |
| 1 | Screens → Capture | Hold to speak, type, pick a photo or PDF, a share arrives |
| 2 | Capture → Understanding | Text: up to five hypotheses from speech, or OCR and PDF text |
| 3 | Understanding → Apply | Creates and commands |
| 4 | Screens → Apply | Swipes, drags, edits on a task |
| 5 | Calendar sync → Apply | `ingest()` of fixed blocks, then a replan |
| 6 | Apply → Scheduler | `plan()` for placements, `learn()` for outcomes |
| 7 | Apply → Store | Tasks, events, model |
| 8 | Apply → Outputs | Reminders, widget timelines, stats rows |

| Component | Page |
| --- | --- |
| Screens | [screens.md](screens.md) |
| Capture | [capture.md](capture.md) |
| Understanding | [nlu.md](nlu.md) |
| Apply | [apply.md](apply.md) |
| Scheduler | [scheduler.md](scheduler.md), [linucb.md](linucb.md) |
| Calendar sync | [sync.md](sync.md) |
| Store | [store.md](store.md), [data.md](data.md) |
| Outputs | [outputs.md](outputs.md), [analytics.md](analytics.md) |

## One spoken task, end to end

1. You hold the mic. `ears.ts` streams audio to the OS recognizer and shows the words as they come.
2. On release, `think()` reads the best of the hypotheses into one or more creates.
3. `apply` calls `plan()`, which picks a slot, and saves the result.
4. Widgets and reminders update, and zen says where the task went and why ("đã xếp vào 21:00 vì …").
5. Later you swipe it done, move it or edit it. `apply` records the outcome, and `learn()` updates the bandit and the word memory.

## Testing

- `pnpm test` runs Vitest across the scheduler, store, NLU and sync parsers. Grid tests (`*.grid.test.ts`) sweep many phrasings. The scheduler bench, reader eval and model build are on [eval.md](eval.md).
- `e2e/` holds Maestro flows for capture, views, task detail, search and campus connect.
- `test/msw` mocks the portal and the LMS.

## Editing the diagrams

The SVGs are drawn by [`diagrams.py`](diagrams.py): C4 boxes with `B(...)`, code maps with `C(...)` on a three-column grid, the ERD with `entity(...)`, and the kernel plots from the same formulas as the code. Move a box or reroute an edge there, then run `python3 docs/architecture/diagrams.py`. It prints a warning when text overflows a box. Edges are right-angle paths through the points you give, so keep them in the gaps between boxes. If you renumber an edge, update the table on its page.
