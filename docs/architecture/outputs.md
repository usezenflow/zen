# Outputs

[← Architecture](README.md)

After every change and every sync, zen tells the outside world: notifications for what starts next, widget timelines for the home and lock screen, and one anonymous stats row per outcome.

![Outputs in code](code-outputs.svg)

| # | Open | Look for |
| --- | --- | --- |
| 1 | [widgets.ts:24](../../src/lib/widgets.ts#L24) `pushWidgets` | debounced: many writes, one push |
| 2 | [reminders.ts:119](../../src/lib/reminders.ts#L119) `pushReminders` | the next starts. [reminders.ts:22](../../src/lib/reminders.ts#L22) `learnedLead` learns how early you open a reminder. [nudges.ts:48](../../src/lib/nudges.ts#L48) adds overdue actions |
| 3 | [stats.ts:36](../../src/lib/stats.ts#L36) `record` | queue a row ([analytics.md](analytics.md)) |
| 4 | `expo-notifications` | channels and sounds per kind |
| 5 | [build.ts:24](../../src/widgets/build.ts#L24) `widgetData` | what each widget shows, as timeline entries |
| 6 | `src/widgets/Zen*.ios.tsx`, `Zen*.android.tsx` | the views: Next, Today, Talk, Scan, Exam, and Lock (iOS) |
| 7 | [widgets.ts:82](../../src/lib/widgets.ts#L82) `listenWidgets` | a Done tap on the Today widget comes back as `swipeDone` |
| 8 | the sink | [analytics.md](analytics.md) |

Tests: `reminders.test.ts`, `reminders.push.test.ts`, `nudges.test.ts`, `src/widgets/build.test.ts`.
