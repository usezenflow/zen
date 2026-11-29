# Mind and ears

No language model. Speech is the system recognizer. Everything after it is rules.

## Now

- Ears (`lib/ears.ts`): `expo-speech-recognition`, `vi-VN`, interim results, continuous until the button is released. On-device when Vietnamese is installed (`getSupportedLocales().installedLocales`), else the system's server recognizer. Volume events drive the wave. Every exit (stop, early release, error, app to background, launch after a reload) aborts and deactivates the audio session, so the iOS mic dot clears.
- Mind (`lib/nlu/commands.ts`): `think(text, now, tasks)`.
  - Every line makes at least one task: the reader's, else the whole line as the title with every other field at its default.
  - A line that names tasks you have may act on them (`splitHeard` in `lib/nlu/intent.ts`): done, delete, move, rename, extend, shorten, reopen and postpone ("hoãn gym"); many at once or a whole series ("xoá hết gym") always confirms with a count; a series' weekdays change after a confirm; "hoàn tác" for the last change, "cái 2" to pick a chip, and a question ("mai có gì") opens search. When unsure which task, chips ask, with "Tạo việc mới" to keep the line as a new task.
  - Anything else goes to the rule reader (`nlu/reader`); nothing read means a plain task with the words as title.
- Rules (Nhịp): `readRule` only (`lib/rules.ts`).
- Similarity (`lib/nlu/embed.ts`): `embed` maps accent-folded words to distilled teacher vectors (longest phrase first), unknown words through a char-trigram table, SIF-weighted and L2-normalised. Int8 tables in `nlu/model/embed.json`, built by `scripts/embed`; no model runtime. It feeds the planner's `similar` feature, the effort guess from similar past tasks, and the kind classifier (`nlu/classify.ts`). User tasks get it in `apply`, synced tasks in `materialize`.

## Later

1. More command shapes as they show up in real use.

Done: course names and task titles go to the recognizer as hints (`vocab()` into `listenLive`), and a tie between two tasks asks with chips.
