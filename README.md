<p align="center"><img src="assets/images/icon.png" width="104" alt="zen"></p>

<h1 align="center">zen</h1>

<p align="center"><b>Say what you need to do. zen finds the time.</b><br>
The calm planner that plans for you, learns how you work, and keeps it all on your phone.</p>

<p align="center">
  <a href="https://github.com/usezenflow/zen/releases/latest"><b>Download for Android</b></a> ·
  <a href="https://github.com/usezenflow/zen/releases/latest">iOS build</a> ·
  <a href="docs/architecture.md">How it works</a>
</p>

---

Your to-do list doesn't need another grid to fill in. It needs someone to look at your week and say *"this fits at 9 tonight."*

Hold one button and say it the way you'd tell a friend: *"ôn thi giải tích 2 tiếng trước thứ sáu"*, *"gọi mẹ tối nay"*, *"pay the electricity bill by Friday"*. zen understands it, finds the right free slot, and fits it around everything else. Then it watches what you keep, move and finish, so tomorrow's plan fits you better than today's.

No account. No sign-up. No cloud brain reading your life.

## What you get

**🌊 A plan that makes itself.** Tell zen what and by when; it decides when. Big things are split into sittings, deadlines get prep time, and when your day changes, only what needs to move moves.

**🧠 It learns you.** Your shorthand, how long things really take, which days suit which work, whether you're a morning lark or a night owl. zen picks it up from your edits, with no setup and no questionnaire.

**🪷 Calm by design.** One card shows what's now. Swipe right when it's done, left for later. The rest of the day flows quietly below. No streaks, no badges, no guilt.

**🎙️ Capture in a breath.** Hold to speak, type, share from any app, or point the camera at a notice or a schedule. Widgets on your home and lock screen show what's next and let you check it off without opening the app.

**🔒 Private by construction.** Understanding and planning run on your phone. Nothing you write ever leaves it, only an anonymous daily count with no titles and no text.

**🤝 Honest.** zen tells you what it did and why: *"moved to 21:00 because your afternoon filled up."* It never pretends.

**🪞 Mặt hồ, your reflection.** See the hours you do your best work, what zen has learned about you, and the rules you've given it, in plain words.

## Works with the calendar you already have

Fixed commitments (classes, exams, meetings) come in from outside and stay put; zen plans everything else around them. The first connector syncs a university portal and Moodle LMS in the background. More are coming, and zen works fully without any.

## Speaks your language

Built for natural spoken Vietnamese, with English understood too. It copes with half-heard words, typos, telex slips, relative dates and even lunar holidays.

## Get it

- **Android:** grab `zen-android.apk` from the [latest release](https://github.com/usezenflow/zen/releases/latest).
- **iOS:** an unsigned build is on the same page for sideloading. App Store coming.

zen checks for new versions itself and shows you what changed.

---

## For the curious

zen is an Expo / React Native app with no backend for your data. Speech goes through the system recognizer, a rule reader with tiny static embeddings turns words into tasks, and a contextual bandit (LinUCB) learns which hours you actually keep. In a 30-day simulation the learned planner kept 58% of placements untouched, against 27% for a greedy scheduler ([ADR-0001](docs/adr/0001-local-first.md)). Those are simulated results, not field data.

- [Architecture](docs/architecture.md), with C4 diagrams
- [Product](PRODUCT.md) · [Design](DESIGN.md) · [Mind and ears](docs/mind.md) · [Decisions](docs/adr/)

```bash
pnpm install
pnpm expo run:ios     # dev build; speech recognition needs native code
pnpm test
```

## License

Source-available, all rights reserved: read and study it, no redistribution. See [LICENSE](LICENSE).
