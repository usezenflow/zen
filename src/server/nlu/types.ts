import { normHoliday } from "@/shared";

export interface QuotaResult {
  allowed: boolean;
  /** Seconds until the tightest blocked window clears; 0 when allowed. */
  retryAfter: number;
}

export const EXAM_FORMATS = [
  "Thi máy",
  "Vấn đáp",
  "Trắc nghiệm",
  "Tự luận",
  "Báo cáo",
] as const;
export type ExamFormat = (typeof EXAM_FORMATS)[number];

/** Run on `normHoliday` output, first match wins. A lone "TL", "TN" or "VĐ" is a format; inside a title it is not. */
const FORMAT_WORDS: [ExamFormat, RegExp][] = [
  ["Báo cáo", /\bbao cao\b|\bbc\b|\bdo an\b|\btieu luan\b/],
  ["Vấn đáp", /\bvan dap\b|^vd$/],
  ["Tự luận", /\btu luan\b|^tl$/],
  ["Trắc nghiệm", /\btrac nghiem\b|^tn$/],
  ["Thi máy", /\bthi may\b|\btren may\b|\bthuc hanh\b/],
];

/** The exam format a text names, in full or abbreviated; null when it names none. */
export function examFormatOf(
  text: string | null | undefined,
): ExamFormat | null {
  const t = normHoliday(text ?? "");
  return FORMAT_WORDS.find(([, re]) => re.test(t))?.[0] ?? null;
}

export interface CompoundSubTask {
  title: string;
  durationShare: number; // percentage of total budget (e.g. 0.5, 0.25)
}
