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

## Repeats, said and edited

[`repeat.ts`](../../src/zen/lib/nlu/reader/repeat.ts) reads the parts of a repeat: its days, start, end, count and the days left out. Three places share it, so the same words work everywhere:

- a new line, in the reader ("chạy bộ mỗi ngày trong 2 tuần");
- the plan on the add screen, in [`edit-item.ts`](../../src/lib/capture/edit-item.ts) ("đến cuối tuần sau", "chỉ 3 buổi");
- a saved series, in [`series.ts`](../../src/lib/series.ts) ("trừ chủ nhật", "thêm 2 buổi").

A saved series is one row per sitting, because each sitting has its own time and done state. No rule is stored: the weekdays come from the rows (`seriesWeekdays`). So a series that lasts one week and skips a day counts that weekday as off, and one every two weeks grows weekly.

`every` says how often ("hàng tuần", "cách tuần", "2 tuần 1 lần"): on a plan it becomes the rule; on a saved series the days between are skipped, from this sitting on. "tất cả lùi 1 ngày" and "tất cả sang tuần sau" move each sitting ahead by that much, and "đổi t4 sang t5" swaps one weekday. A move that would put a sitting in the past is refused.

A new title, place or note on a sitting asks how far it goes: this one, or the whole series. Text goes to every sitting, past ones too. A new time or length goes to the sittings still ahead.

## Sessions, added and dropped

A line that adds or drops sessions ("thêm 1 buổi tối nay", "+2 buổi cuối tuần", "bớt 1 buổi t6") leaves the item where it is. [`sittings.ts`](../../src/zen/lib/nlu/reader/sittings.ts) finds each count and the words that belong to it, `POST /nlu/edit` returns them as `sittings`, and [`home/sittings.ts`](../../src/lib/home/sittings.ts) turns each into one create per session. The server previews their times, and `joins` links the saved rows to the item's repeat, prep or plan. Words after a count describe the new sessions, up to a part that moves, renames or resizes the item. On a repeat, a count alone ("thêm 2 buổi") grows it by its rule.

A new task's count goes through [`repair.ts`](../../src/zen/lib/nlu/reader/repair.ts), which turns each wording into one the rules read: "3 buổi tối tuần sau" is "buổi tối 3 buổi tuần sau", "mỗi ngày 2 buổi" is "mỗi sáng và tối", "vài buổi" is three. "2 buổi sáng 1 buổi tối" becomes two tasks. "trong tuần", "tuần này" and "this week" are the days left up to Sunday, so "tuần này 2 buổi chiều hoặc tối" is two sessions spread over those days, each in the afternoon or the evening. A session with no said length is its class's sitting, an hour for a chore, else 90 minutes, also in a repeat ("3 buổi/tuần"). Beside named days ("2 buổi t3 t5") the count is shared by them, in [`sizing.ts`](../../src/zen/lib/nlu/reader/sizing.ts).

## Words added to a plan

Words typed after the line on the add screen change the plan shown, also one already changed by hand. Taking them off goes back to the earlier plan. When no edit reads them, [`use-capture-submit.ts`](../../src/hooks/use-capture-submit.ts) tries them as more of the name, place or note, then as another task. Otherwise the plan stays and the screen says it did not get them.

## Start and end, edited

On an edit line a clock alone is the start: "10pm" moves the task there at the same length. An end changes the length and keeps the start: "kết thúc 9:30pm", "-> 9:30pm", "> 21h30", "đến 21h30", "until 9:30pm". The start moves only when the end is not after it, or the line also says a length ("90 phút, -> 9:30pm"). "8pm -> 9:30pm" sets both. "-> 9:30" on a task at 20:00 is 21:30. [`endAt`](../../src/lib/home/edit.ts) holds the rule for the add screen and saved tasks.

## How it learns from you

Understanding gets more personal with use. Whenever you fix a task by hand, `apply` tells the learner which field you changed. Next time, the reader's guesses for alike tasks lean toward what you did. Everything is kept in one JSON document, `kv['nlu.learn']` ([data.md](data.md)), with a 45-day half-life so old habits fade.

| You fix… | zen learns | How |
| --- | --- | --- |
| a word in a title ("CTDL" → "Cấu trúc dữ liệu") | a word rule, applied to future titles | `lex` rules count good and bad uses; a rule is active once `good − 2·bad ≥ 2`. Undoing a reader repair adds it to `rejected`, so it stops being made |
| the length | how far your lengths run from zen's guess, per class of work | `lengthMults` in [`reader.ts`](../../src/server/reader.ts) works it out from your tasks at each read and stores nothing. The newest 200 that count are those whose length you said or changed, or that you finished. A guess left alone does not count |
| the deadline | your usual lead time | ridge regression on days from creation to due over 14 title features, plus the weighted median of alike samples; `dueGate` learns whether you set one at all |
| the place | your places for alike tasks | one small ridge arm per place label |
| the kind | the kind of alike tasks | the most common kind among similar samples |

"Alike" means close in a 96-dim title + note vector plus shared salient words ([`sampleSim`](../../src/lib/nlu/learn.ts#L324)). Predictions are **conservative**: the ridge's mean minus one standard deviation of doubt ([`conservative`](../../src/lib/nlu/learn.ts#L199)), so one odd edit never swings the next guess. Nothing you said out loud is ever overridden: a length or date in the text always wins over a learned one.

![How it learns, in code](code-nlu-learning.svg)

| # | Open | Look for |
| --- | --- | --- |
| 1 | [apply.ts:453](../../src/lib/apply.ts#L453) | the hand-edit branch: which `learn*` to call |
| 2 | [learn.ts:375](../../src/lib/nlu/learn.ts#L375) `learnTitle`, [learn.ts:610](../../src/lib/nlu/learn.ts#L610) `learnDuration`, [learn.ts:633](../../src/lib/nlu/learn.ts#L633) `learnDeadline`, [learn.ts:663](../../src/lib/nlu/learn.ts#L663) `learnLocation`, [learn.ts:700](../../src/lib/nlu/learn.ts#L700) `learnKind` | one teacher per field |
| 3 | [learn.ts:299](../../src/lib/nlu/learn.ts#L299) `nluFeatures`, [learn.ts:220](../../src/lib/nlu/learn.ts#L220) `contextVec` | how a task is described |
| 4 | [learn.ts:141](../../src/lib/nlu/learn.ts#L141) `updateRidge`, [learn.ts:150](../../src/lib/nlu/learn.ts#L150) `adjustRidgeB` | the same `A += xxᵀ, b += r·x` as LinUCB; re-teaching one task replaces its old lesson |
| 5 | [reader.ts:509](../../src/lib/nlu/reader/reader.ts#L509) `applyLearnedItem(...)`, [reader.ts:426](../../src/lib/nlu/reader/reader.ts#L426) `correctTitle(...)` | where every new reading consults the memory |
| 6 | [learn.ts:722](../../src/lib/nlu/learn.ts#L722) `applyLearnedItem` | ridge + nearest samples → length, sittings, due date, place |
| 7 | [learn.ts:858](../../src/lib/nlu/learn.ts#L858) `learnedKindOf` | used by [adapt.ts:26](../../src/lib/nlu/adapt.ts#L26) `kindOf` |

## Code: the reader

![The reader, in code](code-nlu.svg)

| # | Open | Look for |
| --- | --- | --- |
| 1 | [index.tsx:560](../../src/app/index.tsx#L560) | the capture hands text over |
| 2 | [commands.ts:12](../../src/lib/nlu/commands.ts#L12) `think` → [intent.ts:740](../../src/lib/nlu/intent.ts#L740) `splitOf` | commands on existing tasks are split off first |
| 3 | [adapt.ts:148](../../src/lib/nlu/adapt.ts#L148) `readActions`, [adapt.ts:111](../../src/lib/nlu/adapt.ts#L111) `readFull` | one text or the best of several |
| 4 | [reader.ts:566](../../src/lib/nlu/reader/reader.ts#L566) `readBest`, [reader.ts:133](../../src/lib/nlu/reader/reader.ts#L133) `read` | the pipeline driver. Read `read` top to bottom |
| 5 | [repair.ts:1775](../../src/lib/nlu/reader/repair.ts#L1775) `repair` | S0 |
| 6 | [segment.ts:221](../../src/lib/nlu/reader/segment.ts#L221) `segment` | S1 |
| 7 | [mentions.ts:1509](../../src/lib/nlu/reader/mentions.ts#L1509) `mentionsOf` | S2 |
| 8 | [roles.ts:44](../../src/lib/nlu/reader/roles.ts#L44) `roleOf` | S3 |
| 9 | [assemble.ts:1344](../../src/lib/nlu/reader/assemble.ts#L1344) `clauseItems` | S4–6, the largest file (about 3,000 lines) |
| 10 | [sizing.ts:176](../../src/lib/nlu/reader/sizing.ts#L176) `sizeItems` | lengths and sittings |
| 11 | [frame.ts:276](../../src/lib/nlu/frame.ts#L276) `frameOf`, [size.ts:147](../../src/lib/nlu/size.ts#L147) `sizeOf`, [kind.ts:28](../../src/lib/nlu/kind.ts#L28) `kindOf` | what kind of work, how long |
| 12 | [classify.ts:16](../../src/lib/nlu/classify.ts#L16) `classify`, [embed.ts:79](../../src/lib/nlu/embed.ts#L79) `embed` | the title vector and the kind classifier |
| 13 | the learning memory | above |
| 14 | [outline.ts:309](../../src/lib/nlu/reader/outline.ts#L309) `outline` | pasted lists and syllabi, read by their lines |

How it is tested and trained: [eval.md](eval.md).

## Tasks that prepare for an event

"Chuẩn bị cho họp nhóm", "ôn thi CSDL" and "làm slide trước buổi họp" name an event already in the calendar. `src/server/prep/named.ts` looks for it among the next 120 days: exams, classes, busy blocks, assignments and other tasks, the nearest first. The task is linked to it (`prepForSessionId`), its deadline is the event's start, and the screens show the event's name with the deadline. A time said for the work itself stays: "tối nay chuẩn bị cho họp nhóm" is done tonight. "Ôn" alone looks only at exams. When a student moves the event, open tasks due at its old start take the new one, and study left after an exam that came earlier is planned again before it. No match leaves the task as it was read.

## Changes said in the same line

`changesIn` in [reader.ts](../../src/server/reader.ts) finds the first clause after a comma that only changes something: "thêm 30p", "dời sang 10h", "thêm t7". The words before it are read as usual. That clause and the ones after it go through `editItem`, the code the add screen uses for an edit line, on the last item said. If one of them is not understood, the whole line is read as before.

A reminder of `0` minutes is no reminder ("không nhắc"). An empty list is the student's default one.

## A change that lands on a fixed event

Save first asks where the change would put each session. A series edit answers with a dry run (`dryRun` on `PATCH /sessions/series/:id`). When one runs into a class, an exam or busy time ([covers.ts](../../src/lib/home/covers.ts)), the sheet names the first and waits for "Vẫn lưu".
