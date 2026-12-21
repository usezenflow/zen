import type { HolidayKind, HolidayTier } from "@/shared";

/** Holiday art from `mockups/calendar-holidays.html`. Keep in sync with the mockup. */

export interface HolidayArt {
  /** Base fill. */
  tone: string;
  /** Accent. */
  gold: string;
  /** Ink on light. */
  ink: string;
  /** Ink on dark. */
  inkDark: string;
  /** i18n key of the kind label. */
  labelKey: string;
  tier: HolidayTier;
}

export const HOLIDAY_ART: Record<HolidayKind, HolidayArt> = {
  TET: { tone: "#E8463C", gold: "#F5B301", ink: "#8E1D16", inkDark: "#FFB4AA", labelKey: "holiday.kind.tet", tier: 4 },
  NEW_YEAR: { tone: "#FFB020", gold: "#FFE08A", ink: "#7A4E00", inkDark: "#FFD27A", labelKey: "holiday.kind.new_year", tier: 3 },
  NATIONAL: { tone: "#DA251D", gold: "#F5B301", ink: "#9A1510", inkDark: "#FF9C94", labelKey: "holiday.kind.national", tier: 2 },
  REUNIFICATION: { tone: "#DA251D", gold: "#F5B301", ink: "#9A1510", inkDark: "#FF9C94", labelKey: "holiday.kind.national", tier: 2 },
  LABOR: { tone: "#E0612B", gold: "#FFC85A", ink: "#8F3510", inkDark: "#FFB48E", labelKey: "holiday.kind.national", tier: 2 },
  HUNG_KINGS: { tone: "#B8862B", gold: "#FFD98A", ink: "#6E4C0E", inkDark: "#F2CF8A", labelKey: "holiday.kind.national", tier: 2 },
  CHRISTMAS: { tone: "#2F9E5B", gold: "#E9FFF1", ink: "#1E6B3C", inkDark: "#9BE6B8", labelKey: "holiday.kind.christmas", tier: 1 },
  VALENTINE: { tone: "#FF5C8A", gold: "#FFD0DF", ink: "#A3325A", inkDark: "#FFB3CA", labelKey: "holiday.kind.valentine", tier: 1 },
  WOMEN: { tone: "#E85BA8", gold: "#FFD0E8", ink: "#9C2C6E", inkDark: "#FFB8DE", labelKey: "holiday.kind.women", tier: 1 },
  TEACHER: { tone: "#7A6CF0", gold: "#D8D2FF", ink: "#4A3FB0", inkDark: "#CFC8FF", labelKey: "holiday.kind.teacher", tier: 1 },
  MID_AUTUMN: { tone: "#FF9A3D", gold: "#FFE08A", ink: "#8A4A08", inkDark: "#FFC48A", labelKey: "holiday.kind.mid_autumn", tier: 1 },
  FAMILY: { tone: "#38A6A0", gold: "#B9F0EA", ink: "#1E6E69", inkDark: "#9EE6E0", labelKey: "holiday.kind.family", tier: 1 },
  BIRTHDAY: { tone: "#3E9BF0", gold: "#FFD66B", ink: "#1C5EA8", inkDark: "#A8D2FF", labelKey: "holiday.kind.birthday", tier: 1 },
  OTHER: { tone: "#E8463C", gold: "#FFD0C8", ink: "#A8231C", inkDark: "#FFA59E", labelKey: "holiday.kind.other", tier: 1 },
};

/** Inner markup of the 24 by 24 outline glyph. Stroke 1.7, round caps and joins. */
export const HOLIDAY_GLYPH: Record<HolidayKind, string> = {
  TET: '<path d="M9.53 8.60A3.2 3.2 0 1 1 14.47 8.60A3.2 3.2 0 1 1 15.99 13.30A3.2 3.2 0 1 1 12.00 16.20A3.2 3.2 0 1 1 8.01 13.30A3.2 3.2 0 1 1 9.53 8.60Z"/><circle cx="12" cy="12" r="1.7"/>',
  NEW_YEAR: '<circle cx="12" cy="12" r="1.6"/><path d="M12 6.5V2.5" transform="rotate(0 12 12)"/><path d="M12 7.5V4.5" transform="rotate(45 12 12)"/><path d="M12 6.5V2.5" transform="rotate(90 12 12)"/><path d="M12 7.5V4.5" transform="rotate(135 12 12)"/><path d="M12 6.5V2.5" transform="rotate(180 12 12)"/><path d="M12 7.5V4.5" transform="rotate(225 12 12)"/><path d="M12 6.5V2.5" transform="rotate(270 12 12)"/><path d="M12 7.5V4.5" transform="rotate(315 12 12)"/>',
  NATIONAL: '<path d="M12 2.8l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.7 1-6.1-4.4-4.3 6.1-.9z"/>',
  REUNIFICATION: '<path d="M5 21V3.5"/><path d="M5 4h13l-2.6 4 2.6 4H5"/><path d="M11 6.3l.6 1.3 1.4.1-1.1.9.4 1.4-1.3-.8-1.3.8.4-1.4-1.1-.9 1.4-.1z"/>',
  LABOR: '<path d="M10 10V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5"/><path d="M14 6a6 6 0 0 1 6 6v3"/><path d="M4 15v-3a6 6 0 0 1 6-6"/><rect x="2" y="15" width="20" height="4" rx="1"/>',
  HUNG_KINGS: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="12" r="6.4" stroke-dasharray="1.6 2.4"/><path d="M12 9.2V7.6" transform="rotate(0 12 12)"/><path d="M12 9.2V7.6" transform="rotate(45 12 12)"/><path d="M12 9.2V7.6" transform="rotate(90 12 12)"/><path d="M12 9.2V7.6" transform="rotate(135 12 12)"/><path d="M12 9.2V7.6" transform="rotate(180 12 12)"/><path d="M12 9.2V7.6" transform="rotate(225 12 12)"/><path d="M12 9.2V7.6" transform="rotate(270 12 12)"/><path d="M12 9.2V7.6" transform="rotate(315 12 12)"/>',
  CHRISTMAS: '<path d="M12 2.5 16.8 8.6h-2.4l4.2 6H5.4l4.2-6H7.2Z"/><path d="M10.6 14.6v5h2.8v-5"/>',
  VALENTINE: '<path d="M12 20.4s-7.6-4.5-7.6-10.1a4.3 4.3 0 0 1 7.6-2.8 4.3 4.3 0 0 1 7.6 2.8c0 5.6-7.6 10.1-7.6 10.1Z"/>',
  WOMEN: '<path d="M12 4c-2.8 0-4.6 2.3-4.6 4.8 0 3.2 2.4 5.3 4.6 5.3s4.6-2.1 4.6-5.3C16.6 6.3 14.8 4 12 4Z"/><path d="M12 8.4c-1.1 0-1.9.9-1.9 2 0 1.2.9 2 1.9 2s1.9-.8 1.9-2c0-1.1-.8-2-1.9-2Z"/><path d="M12 14.1V21"/><path d="M12 18c-2 0-3.4-1.2-3.8-2.8 2 0 3.4 1.1 3.8 2.8Z"/>',
  TEACHER: '<circle cx="8" cy="7.5" r="2.4"/><circle cx="12" cy="5.5" r="2.4"/><circle cx="16" cy="7.5" r="2.4"/><path d="M8 10l4 10 4-10M12 8v12"/><path d="M9.6 16.5h4.8"/>',
  MID_AUTUMN: '<path d="M9 3.5h6"/><path d="M8 6h8c1.7 2.8 1.7 6.7 0 9.5H8C6.3 12.7 6.3 8.8 8 6Z"/><path d="M12 6v9.5M10 6.1c.7 2.8.7 6.9 0 9.4M14 6.1c-.7 2.8-.7 6.9 0 9.4"/><path d="M10 18.2h4M12 18.2V21"/>',
  FAMILY: '<path d="M3.5 10.5 12 3.8l8.5 6.7V20a.8.8 0 0 1-.8.8H4.3a.8.8 0 0 1-.8-.8Z"/><path d="M12 17.4s-2.9-1.7-2.9-3.8a1.6 1.6 0 0 1 2.9-.9 1.6 1.6 0 0 1 2.9.9c0 2.1-2.9 3.8-2.9 3.8Z"/>',
  BIRTHDAY: '<path d="M4 21h16"/><path d="M5 21v-7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7"/><path d="M5 16c1.2 1 2.3 1 3.5 0s2.3-1 3.5 0 2.3 1 3.5 0 2.3-1 3.5 0"/><path d="M12 12V8"/><path d="M12 5.6c.9-.8.9-1.8 0-2.8-.9 1-.9 2 0 2.8Z"/>',
  OTHER: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
};

/** Particle shapes on a 10 by 10 grid. `stroke` set: stroked with round caps, else filled. */
export type HolidayShape =
  | "petal" | "spark" | "burst" | "flake" | "heart" | "star" | "dot" | "pen"
  | "bubble" | "note" | "bolt" | "zzz" | "ember" | "bracket";

export const HOLIDAY_SHAPE: Record<HolidayShape, { d: string; stroke?: number }> = {
  petal: { d: "M5 0C8.4 2.2 9.2 5.4 5 10 .8 5.4 1.6 2.2 5 0Z" },
  spark: { d: "M5 0 6 4l4 1-4 1-1 4-1-4-4-1 4-1z" },
  burst: { d: "M5 .5v9M.5 5h9M1.9 1.9l6.2 6.2M8.1 1.9 1.9 8.1", stroke: 1.3 },
  flake: { d: "M5 .5v9M1 2.8l8 4.4M9 2.8 1 7.2", stroke: 1.1 },
  heart: { d: "M5 9.2C1.1 6.5.2 4.4.6 2.8 1.3.7 4 .3 5 2.3 6 .3 8.7.7 9.4 2.8 9.8 4.4 8.9 6.5 5 9.2Z" },
  star: { d: "M5 .4 6.3 3.6 9.7 3.8 7 5.9 7.9 9.2 5 7.3 2.1 9.2 3 5.9.3 3.8 3.7 3.6Z" },
  dot: { d: "M1.8 5a3.2 3.2 0 1 0 6.4 0 3.2 3.2 0 1 0-6.4 0Z" },
  pen: { d: "M1.5 8.5 8.5 1.5", stroke: 1.8 },
  bubble: { d: "M1.7 5a3.3 3.3 0 1 0 6.6 0 3.3 3.3 0 1 0-6.6 0Z", stroke: 1.2 },
  // Stem and hollow heads: the mockup fills the heads, a single stroked path cannot.
  note: { d: "M3.6 7.6V2l4.8-1.2v5.6M2.6 6.3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3ZM7.4 4.9a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3Z", stroke: 1 },
  bolt: { d: "M5.8.8 2.2 5.6h2.6L3.9 9.2 7.8 4.4H5.2z" },
  zzz: { d: "M1.2 1.6h3L1.2 4.8h3M5.2 4.6h2.8L5.2 7.6h2.8", stroke: 1.1 },
  ember: { d: "M5 1.2c1.5 2 3.1 3.5 3.1 5.6a3.1 3.1 0 0 1-6.2 0c0-1.4.7-2.4 1.5-3.1.1.8.4 1.3 1 1.5C4.2 3.6 4.4 2.4 5 1.2Z" },
  bracket: { d: "M3.6 1.5 1.2 5l2.4 3.5M6.4 1.5 8.8 5 6.4 8.5", stroke: 1.2 },
};

/** Animation class per shape. */
export type HolidayMotion = "fall" | "rise" | "twinkle" | "pop";

export const HOLIDAY_MOTION: Record<HolidayShape, HolidayMotion> = {
  petal: "fall",
  flake: "fall",
  pen: "fall",
  heart: "rise",
  dot: "rise",
  bubble: "rise",
  note: "rise",
  zzz: "rise",
  ember: "rise",
  spark: "twinkle",
  star: "twinkle",
  bracket: "twinkle",
  burst: "pop",
  bolt: "pop",
};

/** Particle colours per kind, as [shape, fill or stroke]. */
export const HOLIDAY_PARTS: Record<HolidayKind, ReadonlyArray<readonly [HolidayShape, string]>> = {
  TET: [["petal", "#FFD466"], ["petal", "#FFC24A"], ["petal", "#FFD466"], ["petal", "#FFB08A"], ["spark", "#F5B301"], ["spark", "#FFE08A"]],
  NEW_YEAR: [["burst", "#FFE08A"], ["burst", "#FFB020"], ["burst", "#FFE08A"], ["spark", "#FFB020"]],
  NATIONAL: [["star", "#F5B301"], ["star", "#FFD65A"], ["star", "#F5B301"], ["star", "#FFD65A"], ["star", "#F5B301"]],
  REUNIFICATION: [["star", "#F5B301"], ["burst", "#FFD65A"], ["star", "#FFD65A"], ["burst", "#F5B301"], ["star", "#F5B301"]],
  LABOR: [["spark", "#FFC85A"], ["dot", "#FF9A5A"], ["spark", "#FFE08A"], ["dot", "#FFC85A"], ["spark", "#FF9A5A"]],
  HUNG_KINGS: [["spark", "#FFD98A"], ["dot", "#E8B860"], ["spark", "#FFE6B0"], ["dot", "#FFD98A"], ["spark", "#E8B860"]],
  CHRISTMAS: [["flake", "#FFFFFF"], ["flake", "#FFFFFF"], ["flake", "#E9F7FF"], ["flake", "#FFFFFF"], ["flake", "#E9F7FF"]],
  VALENTINE: [["heart", "#FF5C8A"], ["heart", "#FF8FB0"], ["heart", "#FF5C8A"], ["heart", "#FFB3CA"]],
  WOMEN: [["petal", "#FFB3D1"], ["petal", "#FF8FC0"], ["petal", "#FFB3D1"], ["petal", "#FFD0E8"], ["petal", "#FF8FC0"]],
  TEACHER: [["petal", "#C9C2FF"], ["petal", "#A89CFF"], ["petal", "#C9C2FF"], ["pen", "#7A6CF0"]],
  MID_AUTUMN: [["dot", "#FFB347"], ["dot", "#FF9A3D"], ["dot", "#FFB347"], ["dot", "#FFD27A"]],
  FAMILY: [["heart", "#38A6A0"], ["heart", "#7FD0C9"], ["heart", "#38A6A0"], ["heart", "#7FD0C9"]],
  BIRTHDAY: [["dot", "#FF7EB3"], ["spark", "#FFD66B"], ["dot", "#7FC4FF"], ["spark", "#FF9A5A"], ["dot", "#B79CFF"]],
  OTHER: [["spark", "#F5B301"], ["spark", "#FFD0C8"], ["spark", "#F5B301"], ["spark", "#FFD0C8"]],
};

/** Particle slots as [left, top] in percent. */
export const HOLIDAY_POS: ReadonlyArray<readonly [number, number]> = [[6, 16], [30, 58], [54, 20], [70, 64], [86, 30], [18, 82]];

/** Kind that also gets a moon disc behind its particles. */
export const HOLIDAY_MOON_KIND: HolidayKind = "MID_AUTUMN";
