import type { PrepKind } from "@/shared";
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
const ASSIGNMENT: Format = { perCredit: 60, maxSit: 120, startDays: 14 };
const REPORT_ASSIGNMENT: Format = {
  perCredit: 180,
  maxSit: 120,
  startDays: 21,
};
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
  const titled = examFormatOf(parent.title);
  if (parent.kind === "EXAM")
    return examFormatOf(parent.examFormat) ?? titled ?? "Tự luận";
  return titled === "Báo cáo" ? titled : null;
}

/** Work is minutes per credit times the section's credits. */
export function prepSize(parent: {
  kind: PrepKind;
  title: string;
  examFormat?: string | null;
  credits?: number | null;
  /** zen: the student's own level in the course, from their marks (0.75 strong to 1.6 failed); 1 when unknown. */
  mult?: number | null;
}): PrepSize {
  const name = prepFormat(parent);
  const format = !name
    ? ASSIGNMENT
    : parent.kind === "EXAM"
      ? FORMATS[name]
      : REPORT_ASSIGNMENT;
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
