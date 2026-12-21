---
name: copy
description: "Write or fix zen's words so they read like a person wrote them: app strings in English and Vietnamese, notifications, commit messages, PR bodies, docs. Use for any user-facing string, i18n-vi.ts entry, or prose that sounds machine-written."
---

# copy

Two kinds of text, one standard: say the fact a reader needs, in the words they use.

## App strings (EN source, VI mirror)
Every string a student reads: notifications, toasts, empty states, sheet titles, hints, labels, buttons.

- Title: the news in 2 to 5 words. `6 new exams`, `3 lịch thi mới`.
- Body: one short instruction or question, at most 6 words. `Plan your revision now.`
- No separators between ideas: no `·`, `—`, `–`, `|`, `→`. Use two sentences or a comma. Time ranges (`9:00 – 10:00`) are fine.
- No source prefix (`DLU · …`) and no boilerplate (`You have…`, `Synced from…`).
- Name who acted: `We moved your task`, `Đã dời việc của bạn`.
- Sentence case. No ALL CAPS, no `uppercase` styling.
- Put the action on the tap target, not in the sentence.
- No sales or assistant words: seamless, effortless, powerful, Hope this helps.

## Vietnamese
- Write what a DLU student would say to a friend, not a translation. `Ôn thi`, not `Chuẩn bị cho kỳ thi`. `Hôm nay rảnh`, not `Không có sự kiện nào`.
- Use the campus's own words: `lịch thi`, `điểm`, `học phí`, `tín chỉ`, `môn`, `tiết`.
- Short. Drop `của bạn` and `vui lòng` unless the sentence breaks without them.
- Full diacritics, always.
- Every new EN string gets its `src/lib/i18n-vi.ts` entry. Run `CI=1 pnpm vitest run src/server` (the i18n spec) after.

## Prose (docs, commits, PR bodies, comments)
- One idea per sentence. Active voice; name the actor.
- The plain word: use, not utilize or leverage. Is, not serves as.
- No dashes as punctuation. Use a period or a comma.
- No stock words: additionally, crucial, delve, enhance, foster, landscape, pivotal, robust, seamless, showcase, testament, underscore.
- No "not just X, but Y", no forced threes, no closing line that restates the point.
- Give the number, not an adverb. `~40 ms`, not `much faster`.
- One hedge at most.
- For a longer piece, or one that still sounds generated, run the `humanizer` skill on it.

## Steps
1. Find the reader and the one thing they need from this text.
2. Write it, or cut the existing text, to the rules above.
3. Read it aloud. Rewrite any line you would not say.
4. Check that every name, number and claim survived.

## Output
The new text, and for each changed string its VI entry.
