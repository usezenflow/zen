import type { SessionCardState, SessionType } from "@/shared";

/**
 * Paper, ink and mint palette from mockups/ui.css. Hex for solid colours, `rgb(r g b / a)` where
 * the alpha is part of the token. `mobile/app/global.css` carries the same values as channels;
 * `mobile/lib/__tests__/palette-sync.test.ts` keeps them equal.
 */
export type Scheme = "light" | "dark";

export const UI = {
  light: {
    background: "#F5F3EE",
    foreground: "#1C1B19",
    card: "#FFFEFB",
    cardForeground: "#1C1B19",
    popover: "#FFFEFB",
    popoverForeground: "#1C1B19",
    primary: "#1C1B19",
    primaryForeground: "#F5F3EE",
    secondary: "#FFFEFB",
    secondaryForeground: "#1C1B19",
    muted: "#ECE9E1",
    mutedForeground: "#66625A",
    accent: "#ECE9E1",
    accentForeground: "#1C1B19",
    border: "#E4E2DD",
    input: "#E4E2DD",
    ring: "#1C1B19",
    destructive: "#8F4A38",
    destructiveForeground: "#F5F3EE",
    kindDanger: "#8F4A38",
    glass: "rgb(255 255 255 / 0.6)",
    glassFloating: "rgb(255 255 255 / 0.72)",
    glassEdge: "rgb(255 255 255 / 0.8)",
    success: "#1F6B2E",
    mint: "#86EF8B",
    mintForeground: "#1C1B19",
    mintTint: "#E3FCE5",
    mintInk: "#1F6B2E",
    bar: "#488055",
    live: "#225A31",
    hit: "#E8E2D4",
    btn: "rgb(28 27 25 / 0.055)",
    line: "rgb(28 27 25 / 0.08)",
    dim: "rgb(245 243 238 / 0.94)",
    scrim: "rgb(28 27 25 / 0.4)",
    scrimSoft: "rgb(28 27 25 / 0.28)",
    sheet: "#F5F3EE",
    glow1: "rgb(195 234 201 / 0.45)",
    glow2: "rgb(206 239 211 / 0.35)",
    kindLec: "#C9E2F2",
    kindLecInk: "#295269",
    kindAsg: "#E1D9F2",
    kindAsgInk: "#524569",
    kindExam: "#F5D7C7",
    kindExamInk: "#6D4025",
    kindStudy: "#CCE6D0",
    kindStudyInk: "#32573A",
    kindTask: "#EDDCB9",
    kindTaskInk: "#61481B",
    kindDnd: "#E0DED7",
    kindDndInk: "#504D44",
    kindHol: "#F4D5D9",
    kindHolInk: "#6C3E45",
  },
  dark: {
    background: "#141413",
    foreground: "#ECEBE7",
    card: "#252422",
    cardForeground: "#ECEBE7",
    popover: "#252422",
    popoverForeground: "#ECEBE7",
    primary: "#ECEBE7",
    primaryForeground: "#141413",
    secondary: "#252422",
    secondaryForeground: "#ECEBE7",
    muted: "#343330",
    mutedForeground: "#A6A39C",
    accent: "#343330",
    accentForeground: "#ECEBE7",
    border: "#292928",
    input: "#292928",
    ring: "#ECEBE7",
    destructive: "#D69C89",
    destructiveForeground: "#141413",
    kindDanger: "#D69C89",
    glass: "rgb(255 255 255 / 0.07)",
    glassFloating: "rgb(52 51 48 / 0.86)",
    glassEdge: "rgb(255 255 255 / 0.12)",
    success: "#A5F0A9",
    mint: "#86EF8B",
    mintForeground: "#141413",
    mintTint: "#243324",
    mintInk: "#A5F0A9",
    bar: "#8EC899",
    live: "#A0DCAC",
    hit: "#3A3833",
    btn: "rgb(255 255 255 / 0.08)",
    line: "rgb(255 255 255 / 0.09)",
    dim: "rgb(20 20 19 / 0.84)",
    scrim: "rgb(0 0 0 / 0.6)",
    scrimSoft: "rgb(0 0 0 / 0.5)",
    sheet: "#2B2A28",
    glow1: "rgb(74 109 81 / 0.28)",
    glow2: "rgb(79 108 84 / 0.16)",
    kindLec: "#2B404D",
    kindLecInk: "#A8D5F0",
    kindAsg: "#40394D",
    kindAsgInk: "#D3C6F0",
    kindExam: "#4E372A",
    kindExamInk: "#F7C0A2",
    kindStudy: "#2E4332",
    kindStudyInk: "#B0DAB8",
    kindTask: "#483B20",
    kindTaskInk: "#E6CA91",
    kindDnd: "#3F3D37",
    kindDndInk: "#D1CDC3",
    kindHol: "#4E3639",
    kindHolInk: "#F5BDC4",
  },
} as const satisfies Record<Scheme, Record<string, string>>;

export type UiToken = keyof (typeof UI)["light"];

/**
 * Colour roles for session blocks. `base` is the fill, stripe and dot; `ink` is the text on it.
 * Late and conflict use the exam kind, so red stays off the calendar grid.
 */
export type SessionTone =
  | "lecture"
  | "exam"
  | "assignment"
  | "task"
  | "dnd"
  | "holiday"
  | "done"
  | "late"
  | "conflict";

export interface SessionToneColors {
  base: Record<Scheme, string>;
  ink: Record<Scheme, string>;
}

const kind = (k: "Lec" | "Asg" | "Exam" | "Study" | "Task" | "Hol"): SessionToneColors => ({
  base: { light: UI.light[`kind${k}`], dark: UI.dark[`kind${k}`] },
  ink: { light: UI.light[`kind${k}Ink`], dark: UI.dark[`kind${k}Ink`] },
});

export const SESSION_TONES: Record<SessionTone, SessionToneColors> = {
  lecture: kind("Lec"),
  exam: kind("Exam"),
  assignment: kind("Asg"),
  task: kind("Task"),
  dnd: kind("Study"),
  holiday: kind("Hol"),
  done: kind("Study"),
  late: kind("Exam"),
  conflict: kind("Exam"),
};

/** Block stripe width in px. */
export const SESSION_STRIPE_WIDTH = 3;

export const SESSION_TYPE_TONE: Record<SessionType, SessionTone> = {
  TASK: "task",
  ASSIGNMENT: "assignment",
  EXAM: "exam",
  LECTURE: "lecture",
  DND: "dnd",
  HOLIDAY: "holiday",
};

const STATE_TONE: Record<SessionCardState, SessionTone> = {
  fluid: "task",
  conflict: "conflict",
  assignment: "assignment",
  exam: "exam",
  lecture: "lecture",
  dnd: "dnd",
};

/** Tone for a card; late wins over the state. */
export function sessionTone(state: SessionCardState, late = false): SessionTone {
  return late ? "late" : STATE_TONE[state];
}

/**
 * Tailwind classes per tone, spelled out so the class scanners see them. `tint` is the solid
 * block fill, `stripe` the 3px left border, `text` the ink.
 */
export const SESSION_TONE_CLASSES: Record<
  SessionTone,
  { tint: string; stripe: string; text: string; dot: string; badge: string }
> = {
  lecture: {
    tint: "bg-session-lecture",
    stripe: "border-l-[3px] border-l-session-lecture",
    text: "text-session-lecture-ink",
    dot: "bg-session-lecture",
    badge: "border-session-lecture/40 bg-session-lecture",
  },
  exam: {
    tint: "bg-session-exam",
    stripe: "border-l-[3px] border-l-session-exam",
    text: "text-session-exam-ink",
    dot: "bg-session-exam",
    badge: "border-session-exam/40 bg-session-exam",
  },
  assignment: {
    tint: "bg-session-assignment",
    stripe: "border-l-[3px] border-l-session-assignment",
    text: "text-session-assignment-ink",
    dot: "bg-session-assignment",
    badge: "border-session-assignment/40 bg-session-assignment",
  },
  task: {
    tint: "bg-session-task",
    stripe: "border-l-[3px] border-l-session-task",
    text: "text-session-task-ink",
    dot: "bg-session-task",
    badge: "border-session-task/40 bg-session-task",
  },
  dnd: {
    tint: "bg-session-dnd",
    stripe: "border-l-[3px] border-l-session-dnd [border-left-style:dashed]",
    text: "text-session-dnd-ink",
    dot: "bg-session-dnd",
    badge: "border-session-dnd/40 bg-session-dnd",
  },
  holiday: {
    tint: "bg-session-holiday",
    stripe: "border-l-[3px] border-l-session-holiday",
    text: "text-session-holiday-ink",
    dot: "bg-session-holiday",
    badge: "border-session-holiday/40 bg-session-holiday",
  },
  done: {
    tint: "bg-session-done",
    stripe: "border-l-[3px] border-l-session-done",
    text: "text-session-done-ink",
    dot: "bg-session-done",
    badge: "border-session-done/40 bg-session-done",
  },
  late: {
    tint: "bg-session-late",
    stripe: "border-l-[3px] border-l-session-late",
    text: "text-session-late-ink",
    dot: "bg-session-late",
    badge: "border-session-late/40 bg-session-late",
  },
  conflict: {
    tint: "bg-session-conflict",
    stripe: "border-l-[3px] border-l-session-conflict",
    text: "text-session-conflict-ink",
    dot: "bg-session-conflict",
    badge: "border-session-conflict/40 bg-session-conflict",
  },
};

/** `#rrggbb` to `[r, g, b]`. */
export function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG 2 contrast ratio between two colours (hex or rgb triples). */
export function contrastRatio(
  a: string | [number, number, number],
  b: string | [number, number, number],
): number {
  const la = luminance(typeof a === "string" ? hexToRgb(a) : a);
  const lb = luminance(typeof b === "string" ? hexToRgb(b) : b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
