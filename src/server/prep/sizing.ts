import type { PrepKind } from "@/shared";
import { BIG_HOMEWORK, frameOf } from "@/zen/lib/nlu/frame";
import { fold } from "@/zen/lib/nlu/reader/fold";
import { T } from "@/zen/lib/nlu/size";
import { isLmsQuizKey } from "../ingestion/core/external-key";
import { DEFAULT_CREDITS } from "../ingestion/core/parse-regist-history";
import { type ExamFormat, examFormatOf } from "../nlu/types";
import { MAX_SITTINGS_PER_DAY, SIT_MIN } from "../scheduler/constants";

/** A prep plan's work, its longest sitting, and how many days before the deadline it starts. */
export interface PrepSize {
  workMinutes: number;
  maxSit: number;
  startDays: number;
}

interface Format {
  perCredit: number;
  maxSit: number;
  startDays: number;
}

const FORMATS: Record<ExamFormat, Format> = {
  "Báo cáo": { perCredit: 240, maxSit: 120, startDays: 21 },
  "Tự luận": { perCredit: 120, maxSit: 90, startDays: 10 },
  "Thi máy": { perCredit: 90, maxSit: 90, startDays: 7 },
  "Trắc nghiệm": { perCredit: 90, maxSit: 60, startDays: 7 },
  "Vấn đáp": { perCredit: 60, maxSit: 45, startDays: 5 },
};
const REPORT_ASSIGNMENT: Format = {
  perCredit: 180,
  maxSit: 120,
  startDays: 21,
};
/** zen: LMS assignments that are no report or big piece cost the same whatever the course's credits. */
const CHORE: PrepSize = { workMinutes: 30, maxSit: 30, startDays: 3 };
const QUIZ: PrepSize = { workMinutes: 60, maxSit: 60, startDays: 5 };
const HOMEWORK: PrepSize = { workMinutes: T.homework.base, maxSit: T.homework.per, startDays: 7 };

// Matched on folded titles. A chore that opens the title wins over what it names: signing up for a project is not the project.
const CHORE_ACT = /^(?:(?:hoan thanh|nop|submit) )?(?:diem danh|attendance|survey|khao sat(?: y kien| mon| hoc phan| giang vien| sinh vien| chat luong| cuoi|$)|xac nhan|confirm|dang ky|sign ?up|register for|registration|link (?:nhom|group)|group link)\b/;
// Anywhere, but only once the title is no big piece and no homework.
const CHORE_WORD = /\b(?:diem danh|attendance|survey|khao sat y kien|(?:nop|hoan thanh|gui|dien|submit)(?: [a-z]+){0,2}? (?:link|form|bieu mau)|(?:link|form) submission)\b/;
const BIG = /\b(?:do an|tieu luan|project|capstone)\b/;

/** zen: what an assignment's title asks for; `report` covers every big piece of writing or building. */
function assignmentKind(title: string): "chore" | "quiz" | "report" | "big" | "homework" {
  const text = fold(title).text.trim();
  if (CHORE_ACT.test(text)) return "chore";
  if (/\bquiz\b/.test(text)) return "quiz";
  if (examFormatOf(title) === "Báo cáo") return "report";
  const { cls } = frameOf(title);
  if (BIG.test(text) || BIG_HOMEWORK.test(text) || cls === "essay" || cls === "thesis") return "big";
  if (cls === "homework") return "homework";
  if (/\b(?:kiem tra|test|trac nghiem)\b/.test(text)) return "quiz";
  return CHORE_WORD.test(text) ? "chore" : "homework";
}

/** zen: a quiz on the LMS arrives as an exam; it is the weekly kind unless its title names a midterm or final. */
export function isWeeklyQuiz(parent: {
  kind: PrepKind;
  title: string;
  externalKey?: string | null;
}): boolean {
  if (parent.kind !== "EXAM" || !isLmsQuizKey(parent.externalKey)) return false;
  const { stakes } = frameOf(parent.title);
  return stakes !== "mid" && stakes !== "final" && !/\b(?:ket thuc (?:hoc phan|mon)|mid-term)\b/.test(fold(parent.title).text);
}

/** How far a sitting may stretch when there are too few days to spread the work. */
const MAX_STRETCH = 2;
const DAY_MINUTES = 24 * 60;

/** Sittings grow by the square root of the pressure, to 2x at most. */
const stretchOf = (pressure: number) =>
  Math.min(MAX_STRETCH, Math.sqrt(pressure));

// The placer takes sittings on the 30 min grid, so a cap rounds down to it.
const onGrid = (minutes: number) => Math.floor(minutes / SIT_MIN) * SIT_MIN;

/** An exam's format, from the portal, else its title; an essay when neither says. Null for an assignment that is no report. */
export function prepFormat(parent: {
  kind: PrepKind;
  title: string;
  examFormat?: string | null;
}): ExamFormat | null {
  if (parent.kind === "EXAM")
    return examFormatOf(parent.examFormat) ?? examFormatOf(parent.title) ?? "Tự luận";
  return assignmentKind(parent.title) === "report" ? "Báo cáo" : null;
}

/** Work is minutes per credit times the section's credits. */
export function prepSize(parent: {
  kind: PrepKind;
  title: string;
  examFormat?: string | null;
  credits?: number | null;
  /** zen: the student's own level in the course, from their marks (0.75 strong to 1.6 failed); 1 when unknown. */
  mult?: number | null;
  externalKey?: string | null;
}): PrepSize {
  if (isWeeklyQuiz(parent)) return QUIZ;
  const kind = parent.kind === "ASSIGNMENT" ? assignmentKind(parent.title) : null;
  if (kind === "chore") return CHORE;
  if (kind === "quiz") return QUIZ;
  if (kind === "homework") return HOMEWORK;
  const format = kind ? REPORT_ASSIGNMENT : FORMATS[prepFormat(parent)!];
  return {
    workMinutes:
      Math.round((format.perCredit * (parent.credits ?? DEFAULT_CREDITS) * Math.min(2, Math.max(0.5, parent.mult ?? 1))) / SIT_MIN) * SIT_MIN,
    maxSit: onGrid(format.maxSit),
    startDays: format.startDays,
  };
}

/**
 * A size for the time left, at one sitting a day, where a part day left counts as a day. `pressure` is the work over what fits in normal
 * sittings; above 1 the sittings grow by its square root, to 2x at most, and the rest of the work is
 * dropped, so a shortage is shared between longer sittings and less work.
 */
export function fitSize(size: PrepSize, leftMinutes: number): PrepSize {
  const days = Math.max(1, Math.ceil(leftMinutes / DAY_MINUTES));
  const pressure = size.workMinutes / (days * size.maxSit);
  if (pressure <= 1) return size;
  const maxSit =
    Math.round((size.maxSit * stretchOf(pressure)) / SIT_MIN) * SIT_MIN;
  return {
    ...size,
    maxSit,
    workMinutes: Math.min(size.workMinutes, days * maxSit),
  };
}

/**
 * The sitting a stated task needs over `days`, at the placer's daily cap of sittings. Grown as `fitSize` grows
 * them, rounded up to the grid; the work is never cut.
 */
export function stretchSit(
  workMinutes: number,
  sit: number,
  days: number,
): number {
  const pressure = workMinutes / (days * MAX_SITTINGS_PER_DAY * sit);
  if (pressure <= 1) return sit;
  return Math.ceil((sit * stretchOf(pressure)) / SIT_MIN) * SIT_MIN;
}
