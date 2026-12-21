import type { SessionType, TitleKind } from "@/shared";
import type { HolidayMotion, HolidayShape } from "./holiday-art";

/** Title art from `mockups/calendar-titles.html`. Keep in sync with the mockup. */

export interface TitleArt {
  /** Base fill. */
  tone: string;
  /** Ink on light. */
  ink: string;
  /** Ink on dark. */
  inkDark: string;
}

/** [shape, fill or stroke, motion override]. Omitted motion comes from `HOLIDAY_MOTION`. */
export type TitlePart = readonly [HolidayShape, string, HolidayMotion?];

export const TITLE_ART: Record<TitleKind, TitleArt> = {
  LAB: { tone: "#2F9FD0", ink: "#13658F", inkDark: "#A5DDF5" },
  SEMINAR: { tone: "#4F7BEA", ink: "#2C4FB0", inkDark: "#B5C7FF" },
  LANGUAGE: { tone: "#8A6CE8", ink: "#4B3DB0", inkDark: "#CBC3FF" },
  MATH: { tone: "#3B82C4", ink: "#24568A", inkDark: "#A9CFF5" },
  CODE: { tone: "#2A9AA8", ink: "#15606B", inkDark: "#A6E3EA" },
  SCIENCE: { tone: "#5B6CD6", ink: "#3442A0", inkDark: "#C5CCFF" },
  REPORT: { tone: "#E0A21B", ink: "#7A5A00", inkDark: "#F6C93C" },
  ESSAY: { tone: "#D9913A", ink: "#7A4A10", inkDark: "#F5B77A" },
  PROJECT: { tone: "#C9A227", ink: "#6B5410", inkDark: "#EBD27A" },
  PRESENT: { tone: "#F2B33D", ink: "#7A5600", inkDark: "#FFD27A" },
  QUIZ: { tone: "#E5C02E", ink: "#6E5A00", inkDark: "#FFE27A" },
  MIDTERM: { tone: "#E8508A", ink: "#A8285E", inkDark: "#FFA9CB" },
  FINAL: { tone: "#C73D6E", ink: "#8C1F48", inkDark: "#FF9CC0" },
  ORAL: { tone: "#D9559E", ink: "#8A2E6E", inkDark: "#FFB0E3" },
  RETAKE: { tone: "#E36A7A", ink: "#9C2F3D", inkDark: "#FFB3BD" },
  SLEEP: { tone: "#7C8CC4", ink: "#3E4B8A", inkDark: "#C5CEFF" },
  MEAL: { tone: "#2BB6A3", ink: "#0E6559", inkDark: "#5EEAD4" },
  COMMUTE: { tone: "#5E8E9C", ink: "#2E5560", inkDark: "#A6D6E0" },
  WORK: { tone: "#3C9E8A", ink: "#17614F", inkDark: "#8DE3CF" },
  GYM: { tone: "#2F8F5A", ink: "#15563A", inkDark: "#8BE0B4" },
  MEET: { tone: "#4FB5A8", ink: "#1F6E63", inkDark: "#9EE8DC" },
  HEALTH: { tone: "#7CC576", ink: "#2E6B2A", inkDark: "#B6F0B0" },
  STUDY: { tone: "#4CAF50", ink: "#2D6B2F", inkDark: "#A8E6AA" },
  READ: { tone: "#9BC53D", ink: "#4F6A14", inkDark: "#D8F3A0" },
  WRITE: { tone: "#62B39A", ink: "#1F6A56", inkDark: "#A2EAD6" },
  SHOP: { tone: "#D8843A", ink: "#7A4212", inkDark: "#FFC08A" },
  CALL: { tone: "#5FA8B8", ink: "#245E6B", inkDark: "#A6E3EF" },
  CLEAN: { tone: "#B0A24A", ink: "#5C5210", inkDark: "#E8E08A" },
  COOK: { tone: "#E07B4F", ink: "#8A3C15", inkDark: "#FFB48C" },
};

/** Inner markup of the 24 by 24 outline glyph. Stroke 1.7, round caps and joins. */
export const TITLE_GLYPH: Record<TitleKind, string> = {
  LAB: '<path d="M9.5 3h5"/><path d="M10.2 3v5.4L5.3 17.2A2 2 0 0 0 7 20.2h10a2 2 0 0 0 1.7-3L13.8 8.4V3"/><path d="M7.4 14.4h9.2"/>',
  SEMINAR: '<path d="M4 7.2A3.7 3.7 0 0 1 7.7 3.5h4.6A3.7 3.7 0 0 1 16 7.2v1.6a3.7 3.7 0 0 1-3.7 3.7H9.6L6.4 15v-2.7A3.7 3.7 0 0 1 4 8.8z"/><path d="M16.4 9.2h.3a3.6 3.6 0 0 1 3.6 3.6v1.4a3.6 3.6 0 0 1-1.6 3V20l-3.2-2.2h-1.9a3.6 3.6 0 0 1-3.2-2"/>',
  LANGUAGE: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.3 2.4 3.3 5.2 3.3 8.5s-1 6.1-3.3 8.5c-2.3-2.4-3.3-5.2-3.3-8.5S9.7 5.9 12 3.5Z"/>',
  MATH: '<path d="M17.5 5.5H7.2l5.4 6.5-5.4 6.5h10.3"/>',
  CODE: '<path d="M8 7.5 3.5 12 8 16.5"/><path d="M16 7.5l4.5 4.5-4.5 4.5"/><path d="M13.6 5.5l-3.2 13"/>',
  SCIENCE: '<circle cx="12" cy="12" r="1.9"/><ellipse cx="12" cy="12" rx="9" ry="3.6"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(-60 12 12)"/>',
  REPORT: '<path d="M14.5 2.8H6.5a2 2 0 0 0-2 2v14.4a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7.5Z"/><path d="M14 2.8v4.7h4.7"/><path d="M8.5 17.5V15M12 17.5V12.5M15.5 17.5V14"/>',
  ESSAY: '<path d="M5 3.5h9l5 5V20a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 5 20z"/><path d="M8 12.5h8M8 16h5"/>',
  PROJECT: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.3l2 2.3h8.7A1.5 1.5 0 0 1 21 8.8v9.7a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/><path d="M3 10.5h18"/>',
  PRESENT: '<rect x="3" y="4" width="18" height="12" rx="1.6"/><path d="M12 16v4.5M8.5 20.5h7"/><path d="M7 12l3-3.2 2.4 2.2 3.6-4"/>',
  QUIZ: '<path d="M12 3a9 9 0 1 1-4.5 16.8L3.5 20.5l1-3.6A9 9 0 0 1 12 3Z"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.2.9-1.2 1.7"/><path d="M12 16.6v.1"/>',
  MIDTERM: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 2.8h6v3.2H9z"/><path d="M8.6 13.2l2.3 2.3 4.6-4.7"/>',
  FINAL: '<path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6 11.6V16c0 1.4 2.7 2.8 6 2.8s6-1.4 6-2.8v-4.4"/><path d="M21.5 9.5v5"/>',
  ORAL: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21M8.5 21h7"/>',
  RETAKE: '<path d="M4.5 12a7.5 7.5 0 0 1 13.2-4.9L20 9.5"/><path d="M20 4.5v5h-5"/><path d="M19.5 12a7.5 7.5 0 0 1-13.2 4.9L4 14.5"/><path d="M4 19.5v-5h5"/>',
  SLEEP: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>',
  MEAL: '<path d="M3.5 11h17a8.5 8.5 0 0 1-17 0z"/><path d="M14 3.5 9.5 9.5M17 3.5 12 9.5"/>',
  COMMUTE: '<rect x="4" y="3.5" width="16" height="13" rx="3"/><path d="M4 11h16M8 20.5l-1.5-3.5M16 20.5l1.5-3.5"/><path d="M8.2 13.8h.1M15.8 13.8h.1"/>',
  WORK: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 12.5h18"/>',
  GYM: '<path d="M6.5 7.5v9M17.5 7.5v9M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>',
  MEET: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><path d="M16 4.9a3.2 3.2 0 0 1 0 6.2M18.5 14.7c1.7.8 2.5 2.6 2.5 5.3"/>',
  HEALTH: '<path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10Z"/><path d="M12 11v4.5M9.8 13.2h4.4"/>',
  STUDY: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z"/>',
  READ: '<path d="M12 6.5C10 5 7.5 4.5 3.5 5v13c4-.5 6.5 0 8.5 1.5 2-1.5 4.5-2 8.5-1.5V5c-4-.5-6.5 0-8.5 1.5Z"/><path d="M12 6.5v13"/>',
  WRITE: '<path d="M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10z"/><path d="M13.5 6.5l3 3"/>',
  SHOP: '<path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H6.4"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/>',
  CALL: '<path d="M5 4h3.5l1.7 4.5-2.2 1.4a11 11 0 0 0 6.1 6.1l1.4-2.2 4.5 1.7V19a1.5 1.5 0 0 1-1.6 1.5A16 16 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4z"/>',
  CLEAN: '<path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z"/><path d="M18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/><path d="M5.5 15l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z"/>',
  COOK: '<path d="M5 11h14v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M5 13.5H2.8M19 13.5h2.2"/><path d="M8.5 7.5c-.6-.9.6-1.6 0-2.6M12 7.5c-.6-.9.6-1.6 0-2.6M15.5 7.5c-.6-.9.6-1.6 0-2.6"/>',
};

/** Sprinkles per kind. Sets the tail on a matched title. */
export const TITLE_PARTS: Record<TitleKind, ReadonlyArray<TitlePart>> = {
  LAB: [["bubble", "#7CD3F2"], ["bubble", "#2F9FD0"], ["bubble", "#B6ECFF"], ["dot", "#2F9FD0"]],
  SEMINAR: [["burst", "#8FB0FF"], ["bubble", "#4F7BEA"], ["spark", "#B5C7FF"], ["burst", "#4F7BEA"]],
  LANGUAGE: [["dot", "#8A6CE8"], ["star", "#CBC3FF"], ["dot", "#B9AEFF"], ["star", "#8A6CE8"]],
  MATH: [["spark", "#3B82C4"], ["spark", "#A9CFF5"], ["spark", "#3B82C4"], ["spark", "#6FA8E0"], ["dot", "#3B82C4"]],
  CODE: [["bracket", "#2A9AA8"], ["bracket", "#7FD0DA"], ["bracket", "#2A9AA8"], ["bracket", "#A6E3EA"]],
  SCIENCE: [["dot", "#5B6CD6"], ["spark", "#9AA5F0"], ["dot", "#5B6CD6"], ["spark", "#C5CCFF"]],
  REPORT: [["spark", "#F5C542"], ["dot", "#E0A21B"], ["spark", "#FFE08A"], ["dot", "#E0A21B"]],
  ESSAY: [["pen", "#D9913A"], ["pen", "#F5B77A"], ["pen", "#D9913A"], ["dot", "#E8A65F", "rise"]],
  PROJECT: [["star", "#C9A227"], ["burst", "#EBD27A"], ["star", "#C9A227"], ["burst", "#C9A227"]],
  PRESENT: [["burst", "#FFD27A"], ["spark", "#F2B33D"], ["burst", "#FFE08A"], ["star", "#F2B33D"], ["spark", "#FFD27A"]],
  QUIZ: [["bubble", "#E5C02E"], ["bubble", "#FFE27A"], ["bubble", "#E5C02E"], ["dot", "#FFE27A"]],
  MIDTERM: [["pen", "#E8508A"], ["spark", "#FFA9CB"], ["pen", "#C73D6E"], ["spark", "#E8508A"], ["pen", "#FFA9CB"]],
  FINAL: [["pen", "#C73D6E"], ["burst", "#FF9CC0"], ["pen", "#E8508A"], ["spark", "#C73D6E"], ["burst", "#FFA9CB"]],
  ORAL: [["bubble", "#D9559E"], ["note", "#FFB0E3"], ["bubble", "#FFB0E3"], ["note", "#D9559E"]],
  RETAKE: [["ember", "#E36A7A"], ["ember", "#FF9C9C"], ["ember", "#E36A7A"], ["spark", "#FFB3BD"]],
  SLEEP: [["zzz", "#7C8CC4"], ["star", "#C5CEFF"], ["zzz", "#3E4B8A"], ["star", "#7C8CC4"], ["spark", "#C5CEFF"]],
  MEAL: [["dot", "#2BB6A3"], ["dot", "#7FE3D3"], ["dot", "#2BB6A3"], ["dot", "#0E6559"]],
  COMMUTE: [["flake", "#A6D6E0", "fall"], ["dot", "#5E8E9C", "fall"], ["flake", "#5E8E9C", "fall"], ["dot", "#A6D6E0", "fall"]],
  WORK: [["burst", "#8DE3CF"], ["spark", "#3C9E8A"], ["burst", "#3C9E8A"], ["spark", "#8DE3CF"]],
  GYM: [["bolt", "#2F8F5A"], ["bolt", "#8BE0B4"], ["bolt", "#2F8F5A"], ["bolt", "#15563A"]],
  MEET: [["bubble", "#4FB5A8"], ["dot", "#9EE8DC"], ["bubble", "#1F6E63"], ["dot", "#4FB5A8"]],
  HEALTH: [["heart", "#7CC576"], ["heart", "#B6F0B0"], ["heart", "#2E6B2A"], ["spark", "#B6F0B0"]],
  STUDY: [["spark", "#4CAF50"], ["dot", "#A8E6AA"], ["spark", "#2D6B2F"], ["dot", "#4CAF50"]],
  READ: [["petal", "#9BC53D"], ["petal", "#D8F3A0"], ["petal", "#9BC53D"], ["petal", "#4F6A14"]],
  WRITE: [["pen", "#62B39A"], ["pen", "#A2EAD6"], ["spark", "#62B39A"], ["dot", "#A2EAD6"]],
  SHOP: [["star", "#D8843A", "fall"], ["star", "#FFC08A", "fall"], ["star", "#D8843A", "fall"], ["dot", "#FFC08A"]],
  CALL: [["bubble", "#5FA8B8", "pop"], ["bubble", "#A6E3EF", "pop"], ["bubble", "#5FA8B8", "pop"]],
  CLEAN: [["spark", "#B0A24A"], ["flake", "#E8E08A"], ["spark", "#B0A24A"], ["flake", "#B0A24A"]],
  COOK: [["ember", "#E07B4F"], ["ember", "#FFB48C"], ["ember", "#E07B4F"], ["dot", "#FFB48C"]],
};

/** Quiet fallback per session type when no title kind matches. Two faint sprinkles. */
export const TYPE_PARTS: Record<Exclude<SessionType, "HOLIDAY">, ReadonlyArray<TitlePart>> = {
  LECTURE: [["dot", "#3B82C4"], ["spark", "#A9CFF5", "twinkle"]],
  TASK: [["petal", "#D8843A"], ["dot", "#FFC08A"]],
  ASSIGNMENT: [["spark", "#E0A21B"], ["dot", "#F5C542"]],
  EXAM: [["spark", "#E8508A"], ["dot", "#FFA9CB"]],
  DND: [["dot", "#2BB6A3"], ["dot", "#5EEAD4"]],
};
