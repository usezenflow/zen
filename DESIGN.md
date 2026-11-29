---
name: zen
description: A local-first personal planner. Hold to speak, and zen finds the time.
colors:
  paper: "#ffffff"
  ink: "#0d0d0f"
  mist: "#676d7a"
  hairline: "#e1e5ec"
  chip: "#f1f3f7"
  soft: "#f5f7fa"
  koi: "#ff8a5c"
  seal: "#d2492f"
  ok: "#0f8f6a"
  warn: "#e8743b"
  warn-ink: "#8a3a1a"
  err: "#d2492f"
  night-paper: "#0d0d0f"
  night-ink: "#f2f3f5"
  night-mist: "#8a8d94"
  night-hairline: "#2a2c31"
  night-chip: "#1a1b1f"
  night-soft: "#15161a"
  night-ok: "#3fe0b0"
  night-warn: "#ff9a73"
  night-warn-ink: "#ffb899"
  night-err: "#ff7a62"
  on-art: "#ffffff"
  art-plan: "#2433f2"
  art-lecture: "#0f8f6a"
  art-exam: "#ff4f2a"
  art-exam-prep: "#e68a00"
  art-assignment: "#c21f86"
  art-assignment-prep: "#4f6bed"
  art-night: "#7a4dff"
  art-clay: "#cf4a2c"
  art-void: "#bdb9d3"
  art-busy: "#8d8f8c"
typography:
  display:
    fontFamily: "Lexend-Light"
    fontSize: "28px"
    fontWeight: 300
    lineHeight: "34px"
    letterSpacing: "-0.56px"
  headline:
    fontFamily: "Lexend-ExtraLight"
    fontSize: "29px"
    fontWeight: 200
    lineHeight: "33px"
    letterSpacing: "-0.58px"
  stat:
    fontFamily: "Lexend-ExtraLight"
    fontSize: "34px"
    fontWeight: 200
    lineHeight: "38px"
    letterSpacing: "-0.68px"
    fontFeature: "tnum"
  spoken:
    fontFamily: "BeVietnamPro-Medium"
    fontSize: "24px"
    fontWeight: 500
    letterSpacing: "-0.48px"
  title:
    fontFamily: "BeVietnamPro-Medium"
    fontSize: "17px"
    fontWeight: 500
    lineHeight: "23px"
  body:
    fontFamily: "BeVietnamPro-Regular"
    fontSize: "17px"
    fontWeight: 400
  meta:
    fontFamily: "BeVietnamPro-Regular"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "21px"
  label:
    fontFamily: "BeVietnamPro-Medium"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: "20px"
  eyebrow:
    fontFamily: "BeVietnamPro-Regular"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
    letterSpacing: "1.1px"
rounded:
  sm: "10px"
  field: "22px"
  card: "28px"
  art: "34px"
  pill: "99px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "14px"
  row: "15px"
  xl: "18px"
  gutter: "24px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "54px"
    padding: "0 14px"
  button-on-art-solid:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    height: "54px"
  button-glass:
    textColor: "{colors.on-art}"
    rounded: "{rounded.card}"
    size: "56px"
  chip-action:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "40px"
    padding: "0 16px"
  card-now:
    backgroundColor: "{colors.art-plan}"
    textColor: "{colors.on-art}"
    rounded: "{rounded.art}"
    height: "236px"
    padding: "20px 20px 0"
  card-suggestion:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "16px 18px"
  sheet:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "16px 20px"
  hold-button:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.pill}"
    size: "74px"
---

# Design System: zen

## Overview

**Creative North Star: "The Quiet Pond"**

zen is a still surface with one living thing in it. The page is paper in the light theme and deep ink in the dark one, with plain text, hairlines and almost no chrome. Colour appears only where a task lives: the now card's line-field art, the dots and blocks in the day, week and month views, and the koi of the ensō mark. Everything else stays monochrome, so you look first at what is happening now.

Screens are calm until touched. The density sits between Apple's own apps and a notebook page: generous 24pt gutters, large readable type (17pt body, 16pt floor for labels), and one primary action per card. Motion is one quick ease-out curve with no overshoot. Presses dip slightly, new cards land with a small scale-in, and siblings glide when something above them changes. Reduce Motion holds the ensō still.

The system follows the iPhone first (one shared look, Android follows), aiming for the feel PRODUCT.md commits to: fast, smooth, sleek, minimal, like Apple's design.

**Key Characteristics:**
- Monochrome paper UI; ink is the only interactive accent.
- Colour is task data: each kind of task owns a four-stop line-field palette.
- Koi orange is the brand, used on the mark and nowhere as a UI state.
- Flat at rest; only things floating above the page get blur or shadow.
- Soft, certain shapes: pills and 22–34pt corners.
- One easing curve, short durations (90–240ms).

## Colors

A paper-and-ink neutral pair carries the interface. Saturated colour is reserved for task art and four semantic states.

### Primary
- **Ink** (light theme `ink`, dark theme `night-ink`): text, icons and the accent at once. Primary buttons, the hold button and selected states are filled with ink, with paper-coloured text on top. There is no separate "blue link" colour.

### Secondary
- **Koi Orange** (`koi`): the brand. It colours the koi ensō mark (logo, widgets, empty and loading states) and is the same in both themes. It is not used for buttons or states.
- **Vermilion Seal** (`seal`): a seal-red point, such as the dot that marks a proposed move. It shares its value with `err` in the light theme.

### Tertiary: task art
Each task kind has a four-stop palette (a ground start, b the field, c ground end, d the edge field); the frontmatter lists the field (b). The grounds are deep, so white `on-art` text reads on them. These palettes are the same in both themes.
- **Lagoon** (`art-plan`): plans.
- **Moss** (`art-lecture`): classes.
- **Citrus** (`art-exam`): exams.
- **Amber Ochre** (`art-exam-prep`): exam prep.
- **Dusk** (`art-assignment`): assignments.
- **Indigo Slate** (`art-assignment-prep`): assignment prep.
- **Night** (`art-night`): work and finance.
- **Clay** (`art-clay`): self and other.
- **Mist** (`art-void`): an unscheduled task, a pale mist that isn't anywhere yet.
- **Stone** (`art-busy`): busy blocks, drawn at 55% opacity.

### Neutral
- **Paper** (`paper` / `night-paper`): the page and sheets.
- **Slate Mist** (`mist` / `night-mist`): secondary text, metadata and the `info` state.
- **Hairline** (`hairline` / `night-hairline`): 1px borders on sheets, suggestion cards, outline chips and satellites.
- **Chip** (`chip` / `night-chip`): filled chips, the move proposal and the art-card placeholder.
- **Soft** (`soft` / `night-soft`): the faintest tonal step.

### States
- **ok** (`ok` / `night-ok`): done and on track.
- **info** (mist): information, and what zen changed.
- **warn** (`warn`, with `warn-ink` text / `night-warn`, `night-warn-ink`): look at this, for example "Sau hạn …" (after the deadline).
- **err** (`err` / `night-err`): errors only.

Each state also has a translucent tint (12–18% alpha) for backgrounds. Those live in `src/lib/theme.ts`.

### Named Rules
**The One Living Thing Rule.** Saturated colour on a screen comes from task art or the koi, never from UI chrome. If a button needs colour to be found, the layout is wrong.

**The States Mean Exactly One Thing Rule.** ok = done or on track, info = information or what zen changed, warn = look at this, err = error only. Never use a state colour for decoration or brand.

## Typography

**Display Font:** Lexend (ExtraLight 200, Light 300)
**Body Font:** Be Vietnam Pro (Light 300 through ExtraBold 800)

**Character:** Lexend, set thin (200 and 300) with negative tracking (−0.02em), is the display face for big titles and numbers: light marks on still water. Be Vietnam Pro carries every word of UI copy and renders Vietnamese diacritics cleanly at every weight.

Each weight maps to an exact font face (`ff()` and `fd()` in `src/lib/theme.ts`), because weight matching on custom families is unreliable on iOS and ignored on Android.

### Hierarchy
- **Display** (Lexend 300, 28/34): the task title on the now card.
- **Headline** (Lexend 200, 29/33): screen titles.
- **Stat** (Lexend 200, 34/38, tabular): countdowns and remaining time on art.
- **Spoken** (Be Vietnam Pro 500, 24, −0.48): live transcript words while you hold to speak.
- **Title** (Be Vietnam Pro 500, 17/23): row and suggestion titles.
- **Body** (Be Vietnam Pro 400, 17): reading text.
- **Meta** (Be Vietnam Pro 400, 15/21, mist): secondary lines under a title.
- **Label** (Be Vietnam Pro 500, 16/20): buttons, chips and the hold-to-speak caption. Times use tabular numbers.
- **Eyebrow** (Be Vietnam Pro 400, 13/18, +1.1, uppercase, 90% opacity): the kind label above the title on art.

### Named Rules
**The Display Is For Marks Rule.** Lexend appears only for big titles and numbers. Sentences, buttons and labels are always Be Vietnam Pro.

**The 16pt Floor Rule.** The readable scale (`font` in `src/lib/theme.ts`) puts labels at 16pt and body at 17pt. The only smaller steps are meta (15pt) and eyebrow (13pt), plus 12–14pt inside dense data (week and month grids, chart axes, the Mặt hồ week grid, the toast sub line), where a larger size would not fit the cell.

## Layout

The layout is a single column, portrait only, inside the safe area. Screen edges have a 24pt gutter. Rows step at a 15pt rhythm, and the spacing scale runs 4 / 8 / 12 / 14 / 18 / 24. The home screen is one stack: header, the now card (236pt tall), suggestions and proposals as 16pt-spaced blocks, then the day list. The hold button sits at the bottom centre, within reach of the thumb. Its mic centre is fixed 93pt above the bottom edge so the capture satellites (photo, PDF, type) fan out around it.

Every tappable control reaches at least 48pt. Glyph-sized controls get their missing area from `hitSlop` (`MIN_HIT` in `src/components/tap.tsx`), not a bigger drawing. Choices go in bottom sheets, so the thumb reaches them and the page stays visible.

## Elevation & Depth

The system is flat by default. Cards and rows have no shadows; they separate by tonal steps (paper → chip) and 1px hairlines. Depth is spent only on things that float above the page. These are the hold button, the capture satellites and the bottom sheets, plus system blur (`expo-blur`, intensity 40–60, tinted to match the theme) behind veils and overlays. Where blur would cost a frame on every keystroke, a plain wash replaces it.

### Shadow Vocabulary
- **Hold lift** (`0 18px 30px -20px rgba(0,0,0,0.35)`): under the hold button's 90pt halo.
- **Satellite lift** (`0 12px 24px -14px rgba(0,0,0,0.35)`): under the capture satellites.
- **Sheet lift** (shadow #000, opacity 0.18, radius 30, offset y −10; Android elevation 12): bottom sheets rising from the edge.
- **Art ring glow** (an art field colour at 0.6 opacity, radius 8): the selected ring on art in a list.
- **Text on art** (`SHADOW` in the now card): a soft text shadow so white type holds on bright fields.

### Named Rules
**The Float Earns Shadow Rule.** A surface casts a shadow only if it sits above the page and can be dismissed or held. Resting cards never do.

## Shapes

Shapes are soft and certain. Corners are large and consistent, and actions are pills.
- **Pill** (99): buttons, chips, dots and the hold button.
- **Art** (34): the now card.
- **Card** (28): bottom sheets (top corners only), glass and solid buttons on art, toasts and art in lists.
- **Field** (22): suggestion and proposal cards.
- **Small** (10): small inline blocks.

Borders are 1px hairlines; buttons on art use 1.5px. The ensō is the one organic form: a single brush stroke around a circle, with the koi's eye knocked out.

## Components

### Buttons
Soft and certain: one solid action, quieter companions.
- **Shape:** full pill (99), 54pt tall for primary actions and 40pt for chip actions.
- **Primary:** an ink fill with paper text, Be Vietnam Pro 600 at 15pt.
- **On art:** the near-solid white pill (94% white) is the primary action. Secondary actions are 56pt glass circles: 24% white fill with a 1.5px border at 45% white. "Dời" (postpone) drops to 72% opacity so it reads lighter than "Bắt đầu" (start).
- **Press:** the `Tap` "pop" variant dips to 0.96 scale and 70% opacity in 90ms, then settles back in 140ms on the shared ease-out curve. List rows and menu items use "row" instead, a 14% grey highlight. Settings lines use "fade".

### Chips
- **Action chip:** a 40pt pill with a 1px hairline border, a Be Vietnam Pro 500 15pt label, and an optional leading icon with a 6pt gap.
- **Filled chip:** the chip tone with no border, for proposals and dismissals (36pt tall, 12pt padding).

### Cards / Containers
- **Corner Style:** 22 for suggestions, 34 for the now card.
- **Background:** paper with a hairline border (suggestions), chip (proposals), or task art (the now card).
- **Shadow Strategy:** none at rest (see Elevation & Depth).
- **Internal Padding:** 16–18pt for suggestions, 20pt for art.

### Navigation
The top level is Day, Week and Month on one screen, without a tab bar. Task detail opens on a stack push and keeps the edge-swipe back gesture. Settings, marks and fees are stack screens. Choices and multi-question prompts rise as bottom sheets over a veil, with large back and next arrows.

### Now Card (signature)
The home screen's one living thing: a 236pt card with 34pt corners, filled with the task kind's line-field art. On top of the art sit an uppercase eyebrow, the display title, a vertical 20×64 progress capsule with a stat readout, and a full-width pair of actions at the foot. Swipe right marks it done and swipe left defers it.

### Hold Button (signature)
A 74pt ink circle inside a 90pt paper halo, lifted by the hold shadow, with a 16pt label under it. Holding it starts listening, a volume-driven wave draws below the words, and three 56pt satellites (photo, PDF, type) fan out. Dragging onto a satellite fills it with ink and scales it to 1.18.

### Ensō Koi Mark (signature)
The logo and state glyph. "color" draws the whole koi in koi orange. "line" is the empty-state outline. "load" turns the ring once every 6s and breathes the stroke over 2.1s. "err" tips the ring −24° and fans the tail.

## Do's and Don'ts

### Do:
- **Do** take every colour from `useTheme()` in `src/lib/theme.ts` and design both themes; paper and ink invert, and the art stays the same.
- **Do** keep one solid primary action per card (ink fill, or the near-solid white pill on art) and make the rest quieter.
- **Do** animate with `EASE` (`cubic-bezier(0.25, 1, 0.5, 1)`) from `src/components/tap.tsx`, in 90–240ms, and honour Reduce Motion.
- **Do** reach 48pt touch targets through `MIN_HIT` / `hitSlop`.
- **Do** use the Lexend display face only for titles and numbers, with negative tracking.

### Don't:
- **Don't** put saturated colour on UI chrome; colour belongs to task art and the koi.
- **Don't** use a state colour (ok, info, warn, err) for anything but its one meaning.
- **Don't** give resting cards or rows a shadow.
- **Don't** add an overshoot or bounce curve, or a second easing curve.
- **Don't** go below meta (15pt) outside the eyebrow and dense data grids, or match weights by `fontWeight` alone; use `ff()` / `fd()`.
- **Don't** put a blur behind something that re-renders on every keystroke; use a wash.
