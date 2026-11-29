# Mind and ears

No language model. Speech is the system recognizer. Everything after it is rules.

## Now

- Ears (`lib/ears.ts`): `expo-speech-recognition`, `vi-VN`, interim results, continuous until the button is released. On-device when Vietnamese is installed (`getSupportedLocales().installedLocales`), else the system's server recognizer. Volume events drive the wave. Every exit (stop, early release, error, app to background, launch after a reload) aborts and deactivates the audio session, so the iOS mic dot clears.
- Mind (`lib/nlu/commands.ts`): `think(text, now, tasks)`.
  - Every line makes at least one task: the reader's, else the whole line as the title with every other field at its default. Nothing is edited, done or deleted by voice; that is done on the task by hand.
  - Anything else goes to the rule reader (`nlu/reader`); nothing read means a plain task with the words as title.
- Rules (Nhịp): `readRule` only (`lib/rules.ts`).
- Similarity (`lib/nlu/embed.ts`): `embed` maps accent-folded words to distilled teacher vectors (longest phrase first), unknown words through a char-trigram table, SIF-weighted and L2-normalised. Int8 tables in `nlu/model/embed.json`, built by `scripts/embed`; no model runtime. It feeds the planner's `similar` feature, the effort guess from similar past tasks, and the kind classifier (`nlu/classify.ts`). User tasks get it in `apply`, synced tasks in `materialize`.

## Later

1. `contextualStrings`: pass course names and task titles to the recognizer so "CTDL" or a teacher's name comes back spelled right.
2. More command shapes as they show up in real use.
3. A clarification chip when two tasks tie as the target, instead of picking the earliest.
