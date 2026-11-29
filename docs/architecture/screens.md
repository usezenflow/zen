# Screens

[← Architecture](README.md)

What you see. Expo Router turns every file in `src/app` into a screen. Nearly everything happens on one: the home screen, `index.tsx`, which holds the now card, the day, week and month views, capture, and Mặt hồ. It is the biggest file in the app (about 1,200 lines). Read it as a map of which `lib` function each gesture calls.

![Screens in code](code-screens.svg)

| # | Open | Look for |
| --- | --- | --- |
| 1 | [_layout.tsx:31](../../src/app/_layout.tsx#L31) `Layout` | fonts, theme, the navigation stack, notification taps that open a task |
| 2 | [index.tsx:98](../../src/app/index.tsx#L98) `Home` → [nowcard.tsx:36](../../src/components/nowcard.tsx#L36) `NowCard` | the card: swipe right calls `swipeDone`, left calls `swipeLater` |
| 3 | [day.tsx:316](../../src/components/day.tsx#L316) `Day`, [week.tsx:107](../../src/components/week.tsx#L107) `Week`, [month.tsx:11](../../src/components/month.tsx#L11) `Month` | the three time views. A drag calls `retime` or `moveToDay` |
| 4 | [hold.tsx:26](../../src/components/hold.tsx#L26) `Hold`, [capture.tsx:43](../../src/components/capture.tsx#L43) `TypeBar` | capture surfaces ([capture.md](capture.md)) |
| 5 | [task/[id].tsx:52](../../src/app/task/%5Bid%5D.tsx#L52) `Detail` | one task: edit fields, sittings, phrases typed on the task |
| 6 | [rhythm.tsx:84](../../src/components/rhythm.tsx#L84) `Rhythm` | Mặt hồ, drawn from `insights()` |
| 7 | [settings.tsx:262](../../src/app/settings.tsx#L262) `Settings` | zen rules, school connection, the stats switch, updates |

Then, inside `Home`, follow what a capture does: [index.tsx:560](../../src/app/index.tsx#L560) calls `think()`, then `apply()`.

The pattern everywhere: a screen never changes data itself. It calls `apply` ([apply.md](apply.md)) and re-renders from the store.

Tests: `src/components/*.ui.test.tsx` and the Maestro flows in `e2e/`.
