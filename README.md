<p align="center"><img src="assets/images/icon.png" width="104" alt="zen"></p>

<h1 align="center">zen</h1>

<p align="center"><b>Say what you need to do. zen finds the time.</b><br>
The calm planner that plans for you, learns how you work, and keeps it all on your phone.</p>

<p align="center">
  <a href="https://github.com/usezenflow/zen/releases/latest"><b>Download for Android</b></a> ·
  <a href="https://github.com/usezenflow/zen/releases/latest">iOS build</a> ·
  <a href="docs/architecture/">How it works</a>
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

**🔒 Private by construction.** Understanding and planning run on your phone. Nothing you write ever leaves it. Up to four times a day zen sends anonymous counts and times (a task made, kept, moved or done), never a title or a note. One switch in Settings stops it.

**🤝 Honest.** zen tells you what it did and why: *"moved to 21:00 because your afternoon filled up."* It never pretends.

**📚 Ready for exams.** Exams from your portal, and ones you type in, get revision time before them. Courses you scored low in get more, ones you aced get less. Marks and fees are one tap away in Settings.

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

zen is [zenflow](https://github.com/usezenflow/zenflow) running entirely on the phone. zenflow's backend services run in-process over a local SQLite store. Its v9 steward, a contextual bandit (LinUCB), was ported to TypeScript and has been zen's own since 2027-01: it fills the day before it uses the night. Speech goes through the system recognizer, and a rule reader with tiny static embeddings turns words into tasks. Anonymous usage goes to a small Cloudflare worker ([sink/](sink/)) that shows zenflow's v9 measures. In a 30-day simulation the learned planner kept 58% of placements untouched, against 27% for a greedy scheduler ([ADR-0001](docs/adr/0001-local-first.md)). Those are simulated results, not field data.

- [Architecture](docs/architecture/), with C4 diagrams
- [Product](PRODUCT.md) · [Design](DESIGN.md) · [Mind and ears](docs/mind.md) · [Decisions](docs/adr/)

### Build from source

```bash
pnpm install
pnpm expo prebuild    # generates ios/ and android/
pnpm expo run:ios     # dev build; speech recognition needs native code
pnpm test
```

For Android, use `pnpm expo run:android`. For a release build on your iPhone:

```bash
pnpm expo run:ios --device --configuration Release
```

`ios/` and `android/` are generated and ignored by git. Run `pnpm expo prebuild` again after pulling or after changing `app.json` or `plugins/`. Otherwise the build keeps the old native setup, and widgets can lose their fonts, for example. Prebuild recreates both folders, so edits made there by hand are lost; `--no-clean` applies changes to the existing folders instead.

## License

Source-available, all rights reserved: read and study it, no redistribution. See [LICENSE](LICENSE).
