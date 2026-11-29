# Architecture

zen is one phone app that does all of its own thinking, plus a tiny anonymous stats sink. This page walks the system from the outside in, using the [C4 model](https://c4model.com): context, containers, components, then a map of where each part lives in the code.

## 1. System context

![C4 system context](c4/1-context.svg)

You talk to zen and zen talks to four things it does not own:

- **Speech recognizer.** The OS recognizer (`expo-speech-recognition`), on device when the language pack is installed. zen gets text; it never runs a speech model itself.
- **Calendars and LMS (optional).** Fixed commitments that zen must plan around. The first connector reads a university portal and a Moodle LMS.
- **Phone OS.** Share sheet in, notifications and widgets out.
- **GitHub Releases.** The app checks `usezenflow/zen` for a newer build.

## 2. Containers

![C4 containers](c4/2-containers.svg)

| Container | Tech | Notes |
| --- | --- | --- |
| Mobile app | Expo SDK 58, React Native, TypeScript | All capture, understanding, planning and learning |
| Widgets | `expo-widgets` (`src/widgets`) | Next, Talk, Scan, Exam, Today, lock screen. The app pushes timelines; Today can mark a task done |
| Local store | `expo-sqlite` (`src/lib/store.ts`) | Tasks, events, the planner model, learned words and rules |
| Secure store | `expo-secure-store` (`src/lib/dlu/creds.ts`) | Only the optional campus login |
| Background sync | `expo-background-task` (`src/lib/dlu/background.ts`) | Runs the same sync code as the foreground when the OS allows |
| Stats sink | Cloudflare Worker (`sink/`) | `POST /e` takes batches, `GET /stats` serves the dashboard |
| Stats DB | Cloudflare D1 (`sink/schema.sql`) | `install, at, policy, arm, x, reward, kind, zeroEdit`. No titles, no text |

There is no backend for user data and no login. Decision: [ADR-0001](adr/0001-local-first.md).

## 3. Components of the mobile app

![C4 components](c4/3-components.svg)

Every change, whatever its source, goes through **Apply**. That is the rule that keeps the rest simple: screens, voice, share, widgets and sync all hand Apply a task or a patch, and Apply replans, records the outcome for learning, writes the store, and returns the words zen will say.

| Component | Where | What it does |
| --- | --- | --- |
| Screens | `src/app`, `src/components` | Expo Router. Home is the now card with day, week and month; plus Mặt hồ, task detail, settings, marks, fees |
| Capture | `src/lib/ears.ts`, `share.ts`, `src/components/capture.tsx` | Hold to speak, typing, share sheet, photo OCR (`expo-text-extractor`), PDF text |
| Understanding | `src/lib/nlu` | `think()` turns a line into tasks. See below |
| Apply | `src/lib/apply.ts` | The single door for changes: ingest, replan, learn, narrate |
| Planner | `src/planner` | `plan()`, `learn()`, `insights()`. See below |
| Calendar sync | `src/lib/dlu`, `src/lib/sync.ts` | Fetch, parse, materialize into fixed blocks, then `apply.ingest` |
| Store | `src/lib/store.ts` | SQLite access; recomputes stored vectors when the embedding version changes |
| Outputs | `reminders.ts`, `widgets.ts`, `stats.ts`, `queue.ts` | Notifications, widget timelines, the anonymous stats queue (flushed at most once a day) |

### Understanding (`src/lib/nlu`)

No language model. A line goes through:

1. **Reader** (`nlu/reader`): rules for spoken Vietnamese and English. Repairs recognizer slips and telex typos, then reads dates, times, parts of day, ranges, repeats, exceptions, lunar holidays, durations and places. `assemble.ts` builds the task.
2. **Embedding** (`nlu/embed.ts`): a static title embedding distilled from a larger teacher, int8 tables in `nlu/model/embed.json`, built by `scripts/embed`. Pure TypeScript.
3. **Classifier** (`nlu/classify.ts`): logistic regression over the embedding (`model/heads.json`), trusted only above a threshold tuned for 90% precision.
4. **Learning** (`nlu/learn.ts`, `nlu/context.ts`): your corrections to titles, kinds, durations, places and deadlines feed back into the next read.

Voice only creates tasks. Editing, finishing and deleting happen by hand. More in [mind.md](mind.md).

### Planner (`src/planner`)

- **Placement** (`place.ts`, `policy.ts`): every task is cut into sittings and placed on a 15-minute grid around fixed blocks, before its deadline.
- **Preference** (`linucb.ts`, `features.ts`, `model.ts`): LinUCB with 24 hour arms plus part-of-day arms, a context of weekday, load, deadline pressure, kind, energy and similarity to past tasks, and a 14-day half-life so old habits fade.
- **Zen rules** (`zen.ts`): rest, early, night and balance. Each weighs zero until your own history shows that breaking it lowers completion, or you make it strict.
- **Ripple replanning**: a change spreads only as far as needed (the neighbours in the day, then a day, then three, then the whole plan), and every moved task is audited against its best slot in the next 30 days.
- **Insights** (`insights.ts`, `grounded.ts`): the model's weights translated into things a friend would notice, for Mặt hồ.
- **Simulator** (`sim.ts`, `bench/`): offline runs that compare policies before they ship.

## Data flow: one spoken task

```
hold mic ─▶ ears (OS recognizer) ─▶ think() ─▶ reader + embed + classify
        ─▶ apply ─▶ plan() picks a slot ─▶ store ─▶ widgets, reminders
        ─▶ narration on screen ("đã xếp vào 21:00 vì …")
later:  swipe done / move / edit ─▶ apply ─▶ learn() updates the bandit and the word memory
```

## Testing

- `pnpm test` runs Vitest across planner, store, NLU and sync parsers. Grid tests (`*.grid.test.ts`) sweep many phrasings; `nlu/reader/eval` holds the reader benchmark.
- `e2e/` holds Maestro flows for capture, views, task detail, search and campus connect.
- `test/msw` mocks the portal and LMS.

## Regenerating the diagrams

The SVGs in `docs/c4/` are hand-laid. Edit the coordinates and text directly; keep the white background so they read in GitHub dark mode.
