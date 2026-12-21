import { useColorScheme } from "react-native";

// Tokens mirror mockups/currents.css: Ink water (.ink, light) and Night current (.night, dark).
// States: ok = done and on track, info = information and what Zen changed, warn = look at this, err = error only.
// raise = grouped lists and fields (--raise), well = the art card's ground under the current (--card), tint = a selected row or today's column.
// pick: what is being picked or typed (caret, text selection, the chosen time, search matches): blue in both worlds, never the warning red.
// glow: night spends light on the current, the selected tab and the mic only; ink water has none (null).
const light = { bg: "#f4f3ef", ink: "#13213a", muted: "#5f6675", line: "#dedcd4", chip: "#ebe9e2", soft: "#fbfaf7", raise: "#fbfaf7", well: "#f8f7f3", tint: "rgba(19, 33, 58, .06)", accent: "#13213a", onAccent: "#f4f3ef", glow: null as string | null, artLine: "#dedcd4", pillBg: "#f4f3ef", pillLine: "#dedcd4", brand: "#ff8a5c", pick: "#2f4fa8", ok: "#2f6f5e", okT: "rgba(47, 111, 94, .14)", info: "#5f6675", infoT: "rgba(95, 102, 117, .12)", warn: "#a6561f", warnT: "rgba(166, 86, 31, .14)", warnInk: "#a6561f", err: "#b8402a", errT: "rgba(184, 64, 42, .12)" };
const dark = { bg: "#04070d", ink: "#e9eef7", muted: "#8f9bb0", line: "#1a2232", chip: "#0b111c", soft: "#0a101b", raise: "#0a101b", well: "#070c15", tint: "rgba(79, 141, 255, .08)", accent: "#e9eef7", onAccent: "#04070d", glow: "#4f8dff" as string | null, artLine: "#121a2a", pillBg: "rgba(4, 7, 13, .55)", pillLine: "#26324a", brand: "#ff8a5c", pick: "#4f8dff", ok: "#35e0b0", okT: "rgba(53, 224, 176, .16)", info: "#8f9bb0", infoT: "rgba(143, 155, 176, .14)", warn: "#ffb36b", warnT: "rgba(255, 179, 107, .16)", warnInk: "#ffb36b", err: "#ff7a62", errT: "rgba(255, 122, 98, .16)" };
// Task-kind hues per world (currents.js KIND): ink water mutes them toward indigo, night current lifts them toward light.
// The current, dots, blocks and bars all take their colour from here; it still names the kind of task.
export const HUE = {
  light: { lecture: "#2f6f5e", assignment: "#9a3b6e", plan: "#2f4fa8", clay: "#b0573a", exam: "#c0452a", exam_prep: "#a6741c", assignment_prep: "#3d5a9e", night: "#5b45b8", void: "#9a9cab", busy: "#8d8f8c" },
  dark: { lecture: "#35e0b0", assignment: "#ff5ac8", plan: "#4f8dff", clay: "#ff8a5c", exam: "#ff6a3d", exam_prep: "#ffc14d", assignment_prep: "#7cc6fe", night: "#9b7bff", void: "#5d6680", busy: "#56607a" },
} as const;

// Same in both modes: art stays colourful on a paper ui.
// Readability scale, grown for touch and small phones (320dp): label/sub 16, md (chips, buttons) 17, meta 16, body 17, title 30.
// currents scale: stat 34 and headline 29 (Lexend 200), card title 28 (Lexend 300), title and body 17, label 16, meta 15.
export const font = { label: 16, sub: 16, md: 17, meta: 15, base: 17, lg: 24, xl: 26, h: 29, card: 28, stat: 34 } as const;
export const space = { gutter: 24, row: 15, xs: 4, sm: 8, md: 12, lg: 14, xl: 18, xxl: 24 } as const;

const fixed = {
  onart: "#ffffff",
  seal: "#d2492f", // vermilion
  // type -> line-field colours (PAL in the reference): a ground start, b the field, c ground end, d the edge field. busy is grey.
  art: {
    plan: { a: "#0a5f7a", b: "#2433f2", c: "#0b2f8f", d: "#7a5cff" }, // lagoon: deep grounds so white text reads
    lecture: { a: "#0b5443", b: "#0f8f6a", c: "#173f6e", d: "#2fd49a" }, // moss
    exam: { a: "#9e2a0c", b: "#ff4f2a", c: "#6a1838", d: "#ffa000" }, // citrus
    exam_prep: { a: "#8a4b08", b: "#e68a00", c: "#5c2d16", d: "#ffd166" }, // warm amber-ochre: prep for an exam
    assignment: { a: "#5c1450", b: "#c21f86", c: "#2e2478", d: "#ff4a5e" }, // dusk
    assignment_prep: { a: "#28357a", b: "#4f6bed", c: "#1d4e6e", d: "#7cc6fe" }, // calm indigo-slate: prep for an assignment
    night: { a: "#1e2a8a", b: "#7a4dff", c: "#35e0ff", d: "#ff5ac8" }, // work, finance (artOf)
    clay: { a: "#6e2a16", b: "#cf4a2c", c: "#1f3c80", d: "#f08a5d" }, // self, other, some assignments
    void: { a: "#f1eff6", b: "#bdb9d3", c: "#fbfafd", d: "#d6d2e6" }, // an unscheduled task: a pale mist that is not yet anywhere
    busy: { a: "#c9c8c2", b: "#8d8f8c", c: "#e6e4de", d: "#a4a6a2" },
  },
  radius: { art: 34, toast: 26, pill: 99, card: 28, grp: 22, field: 16, sheet: 32, sm: 10 },
  font,
  space,
  weight: { light: "300", regular: "400", medium: "500", semi: "600", bold: "700", black: "800" },
} as const;

export type TypeName = keyof typeof fixed.art;

export function useTheme() {
  const isDark = useColorScheme() === "dark";
  const c = isDark ? dark : light;
  return {
    dark: isDark,
    ...c,
    hue: isDark ? HUE.dark : HUE.light,
    ...fixed,
    // legacy keys used by existing screens
    text: c.ink,
    card: c.chip,
    sun: fixed.seal,
    red: fixed.seal,
  };
}
export type Theme = ReturnType<typeof useTheme>;
export const FONT = "Be Vietnam Pro";
// Exact face per weight: iOS weight-matching on custom families is unreliable and Android ignores it.
const FACES: Record<string, string> = {
  "300": "BeVietnamPro-Light", "400": "BeVietnamPro-Regular", "500": "BeVietnamPro-Medium",
  "600": "BeVietnamPro-SemiBold", "700": "BeVietnamPro-Bold", "800": "BeVietnamPro-ExtraBold",
};
export const ff = (w: string | number = "400") => FACES[String(w)] ?? FACES["400"];
// Display face (Lexend 200 / 300) for big titles and numbers only; body text stays on ff(). 200 = headline and stat, 300 = card title.
// Older call sites still pass 500/700/800: they land on 300 until each is set to its mockup weight.
const DISPLAY: Record<string, string> = { "200": "Lexend-ExtraLight", "300": "Lexend-Light" };
export const fd = (w: string | number = "300") => DISPLAY[String(w)] ?? DISPLAY["300"];
// Lexend tracks tight at display sizes (-.02em): pass the font size.
export const track = (size: number) => -0.02 * size;
// Shared timings; the curve is EASE in components/tap.
export const motion = {
  fast: 180,
  progress: 400,
} as const;
