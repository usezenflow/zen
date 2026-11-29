# Product

<!-- impeccable:product-schema 1 -->

## Platform

ios

iOS-first with one shared zen look; Android follows it (home-screen widgets on both, lock-screen widgets on iOS only). Tuned on an iPhone 12 Pro with no Apple Intelligence.

## Users

Anyone with more to do than hours to do it, who would rather say it once than arrange it by hand: makers, professionals, students, parents. Capture a task in a breath, and zen finds the time. It is a general personal planner, not a campus app. The author is the first daily user.

Calendar connectors bring in fixed commitments. The first one is the Đà Lạt University (DLU) portal and Moodle LMS, which the author uses for their own timetable, exams and assignments. It is one thin, optional slice; everything must work fully without it.

## Product Purpose

zen turns loose intentions into a day that actually happens. You say or type what you need to do. zen reads it, places it in a free slot, and learns from what you keep, move, edit and finish, so the next placement fits better. Success means you capture without thinking, trust where zen put things, and finish more of them.

## Positioning

- Say it, and it is planned. Hold to speak, and the plan is made on the phone. No language model and no cloud: the system speech recognizer (on device when Vietnamese is installed), then a rule reader with static embeddings, then a LinUCB bandit planner that learns your hours.
- No login, no onboarding, no backend. The only server is an anonymous stats sink.
- It learns from your edits (abbreviations, typos, durations, places, kinds, weekdays) and says plainly what it learned.
- Zen rules (rest, early, night, balance) switch on only when your own history shows they help you finish.
- Calm by design: one now card, one button, no streaks or badges.

## Operating Context

- Day, week and month views. The home screen is one "now" card: swipe right for done, left for later. Long-press for more.
- Capture by voice (hold to speak), by typing, by share sheet (text, URL, image, PDF), or by camera and photo OCR of notices and exam schedules.
- Widgets: Next, Talk, Scan, Exam countdown, Today (mark done from the home screen), and on iOS the lock screen.
- Mặt hồ (the lake surface, formerly Nhịp): the hours you work best, what zen learned and the rules you set, in plain words such as "Bạn là cú đêm" (you're a night owl).
- Optional calendar connectors sync in the background on the phone. Today: DLU timetable, exams, LMS assignments, marks, fees.

## Capabilities and Constraints

- Local-first: expo-sqlite store, credentials in expo-secure-store, background sync through expo-background-task. Decision record: `docs/adr/0001-local-first.md`.
- Voice by `expo-speech-recognition` (`vi-VN`). Understanding is rules in `src/lib/nlu`. Planning is `src/planner`.
- Voice creates tasks, and a line that names one of yours can act on it: done, delete, move, rename, extend, shorten, reopen, postpone, undo. Anything that touches many tasks, or a whole series, confirms first with a count.
- Synced timetable and exam slots are fixed. Everything else zen may place and replan.
- UI copy is Vietnamese only today (`src/lib/i18n.ts`). Open decision: whether a general audience needs other languages.
- Open decision: how DLU-specific surfaces (marks, fees, portal settings) appear for people who never connect a campus account.

## Brand Commitments

- Name: "zen", in lowercase in copy.
- Voice: natural, honest Vietnamese. Never claim zen moved, learned or did something it didn't, and say why when it couldn't.
- Feel the author made binding: zen, intelligent, personalized, very fast, smooth, sleek, minimal, like Apple's design.
- Existing assets: the app icon (a Z-shaped snake with a koi head, light and dark) in `assets/images/`, five animal state marks, the Lexend (display, numbers) and Be Vietnam Pro (text) fonts, notification sounds in `assets/sounds/`, and static mockups in `mockups/`.
- Look: "Dòng chảy" (currents). Ink water by day, a night current after dark. Colour belongs only to task kinds and the koi.

## Evidence on Hand

- Planner simulator results over 30 days (ADR-0001). Kept rate: full model 0.58, hour-only LinUCB 0.43, greedy 0.27. These are simulated, not real-user results.
- There are no testimonials, user counts or device benchmarks. Model latency and Vietnamese word error rate are still unmeasured on device, so do not cite any.
- License: source-available, all rights reserved (`LICENSE`).

## Product Principles

1. **Zero friction.** Capture comes before everything else. Add no login, no onboarding gate, and no extra step between a thought and a task.
2. **Honest.** The copy reports what zen actually did and why. No false success and no invented intelligence.
3. **Private by construction.** Thinking happens on the device. Nothing personal leaves it except anonymous stats rows.
4. **One thumb.** Every primary action works with one thumb while walking: bottom sheets and large targets.
5. **Fast and quiet.** It should feel instant and smooth. Intelligence shows up as good placements, not as chrome.
