# Understanding

[← Architecture](README.md)

zen understands you without a language model. A line of speech or text goes through a rule reader built for spoken Vietnamese and English, then a tiny static embedding and a classifier. It is all pure TypeScript and offline, so it is fast and the words never leave the phone.

![Understanding](nlu.svg)

| # | From → to | What flows |
| --- | --- | --- |
| 1 | Capture → `think()` | Heard or typed text. Speech brings up to five hypotheses, and `readBest` keeps the best reading |
| 2 | `think()` → Commands on tasks | Parts of a line that clearly name an existing task ("dời họp sang 3h", "xong bài tập toán") become commands on it |
| 3 | `think()` → Reader | Everything else is read as new tasks |
| 4 | S0 → S1 | Repaired text, with a map back to the raw characters so every span points at what you said |
| 5 | S1 → S2 | Clauses, table rows, notice items, outline leaves |
| 6 | S2 → S3 | Mentions: dates, clocks, durations, places, courses, holidays |
| 7 | S3 → S4–6 | Mentions with roles: deadline or start, before or after an anchor, a series, an order |
| 8 | Reader → Actions | Items with confidence |
| 9 | Actions → Frame · kind · size | Verb, stakes and class of work, then minutes, sittings and the due date |
| 10 | Actions → Embed · classify | Title vector, and the kind when the classifier is sure |
| 11 | Actions → Apply | Creates with title, kind, length, due date and repeat |
| 12 | Apply → Learn and context | What you corrected: title, kind, length, place, due date |
| 13 | Store → Learn and context | Learned words, class logs, habits by title, timetable, marks |
| 14 | Learn and context → Actions | Personal priors: your abbreviations, your real durations, your class days |

## The reader stages

| Stage | Files | Does |
| --- | --- | --- |
| S0 Repair | `repair.ts`, `telex.ts`, `telexed.ts`, `spoken.ts`, `fixes.ts` | Decodes markup, cleans unicode and punctuation, dewraps PDF lines, undoes telex slips ("mêting" → "meeting"), turns spoken numbers into digits |
| S1 Segment | `segment.ts`, `table.ts`, `document.ts`, `outline.ts` | Splits lines, numbered sections and clauses. Reads pasted grids, OCR'd schedules, official notices and lists by their structure |
| S2 Mentions | `mentions.ts`, `clocks.ts`, `holidays.ts`, `periods.ts`, `calendar.ts` | Finds dates, times, parts of day, durations, places and courses. Knows lunar holidays and class periods (tiết) |
| S3 Roles | `roles.ts`, `anchor.ts`, `series.ts`, `order.ts`, `daypick.ts`, `implied.ts` | Decides what each mention means: "trước kỳ thi CSDL", "sau buổi Toán", "A rồi B", "hôm có tiết sáng" |
| S4–6 Assemble | `assemble.ts`, `reader.ts` | Builds items, drops what is not a task, scores confidence |

`hints.ts` marks typos and guessed hours in the typing box, so you see what zen assumed.

## Around the reader

- **`think()`** (`commands.ts`): every line makes at least one task. If the reader finds nothing, the whole line becomes the title. A reader bug can never lose what you said.
- **Commands** (`intent.ts`): voice only creates tasks, with one exception. A line whose verb leads and whose target finds a task becomes a command on that task. `patch.ts` reads bare phrases typed on a task's own screen ("mai 3h chiều 90 phút").
- **Embedding** (`embed.ts`): accent-folded words map to vectors distilled from a larger teacher model, and unknown words go through a char-trigram table. The sum is SIF-weighted and L2-normalised. The tables are int8 in `model/embed.json`, built by `scripts/embed`. There is no model runtime.
- **Classifier** (`classify.ts`): logistic regression over the embedding (`model/heads.json`). It sets the kind only above a threshold tuned for 90% precision.
- **Learning** (`learn.ts`, `context.ts`): Bayesian ridge over title features, time-decayed k-NN over similar titles, and token alignment for title auto-correction. Context adds what the text doesn't say: your timetable, habits by title, marks.

More on speech and the roadmap: [mind.md](../mind.md).
