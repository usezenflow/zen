import type { PrepKind } from "@/shared";
import type { User } from "../generated/prisma";
import type { ExamFormat } from "../nlu/types";
import { SIT_MIN } from "../scheduler/constants";
import { isWeeklyQuiz, prepFormat, prepSize } from "./sizing";

type Stages = Record<User["lang"], string[]>;

/** What the sittings of a plan do, in order; `{t}` is the parent's title. A repeated stage takes more sittings. */
const EXAM_STAGES: Record<ExamFormat, Stages> = {
  "Tự luận": {
    VI_VN: ["Ôn lý thuyết {t}", "Luyện đề {t}"],
    EN_US: ["Review {t} theory", "Practice {t} papers"],
  },
  "Trắc nghiệm": {
    VI_VN: ["Ôn khái niệm {t}", "Luyện trắc nghiệm {t}"],
    EN_US: ["Review {t} concepts", "Practice {t} quizzes"],
  },
  "Thi máy": {
    VI_VN: ["Làm lại bài thực hành {t}", "Luyện đề trên máy {t}"],
    EN_US: ["Redo {t} labs", "Practice {t} on a computer"],
  },
  "Vấn đáp": {
    VI_VN: ["Soạn câu hỏi {t}", "Tập trả lời {t}"],
    EN_US: ["List {t} questions", "Rehearse {t} answers"],
  },
  "Báo cáo": {
    VI_VN: [
      "Lập dàn ý báo cáo {t}",
      "Viết báo cáo {t}",
      "Viết báo cáo {t}",
      "Tập trình bày {t}",
    ],
    EN_US: [
      "Outline the {t} report",
      "Write the {t} report",
      "Write the {t} report",
      "Rehearse the {t} talk",
    ],
  },
};
// zen: a weekly LMS quiz is one short review.
const QUIZ_STAGES: Stages = { VI_VN: ["Ôn {t}"], EN_US: ["Review {t}"] };
const REPORT_STAGES: Stages = {
  VI_VN: ["Lập dàn ý {t}", "Viết {t}", "Viết {t}", "Hoàn thiện {t}"],
  EN_US: ["Outline {t}", "Write {t}", "Write {t}", "Polish {t}"],
};
const ASSIGNMENT_STAGES: Stages = {
  VI_VN: ["Làm {t}", "Làm {t}", "Hoàn thiện {t}"],
  EN_US: ["Work on {t}", "Work on {t}", "Finish {t}"],
};

/**
 * One title per sitting, in the student's language: the stages of the parent's format, spread evenly
 * over `count` after the `done` sittings already worked. A whole piece squeezed into one sitting is a speedrun.
 */
export function prepTitles(
  lang: User["lang"],
  parent: {
    kind: PrepKind;
    title: string;
    examFormat?: string | null;
    credits?: number | null;
    externalKey?: string | null;
  },
  count: number,
  done = 0,
): string[] {
  const format = prepFormat(parent);
  const stages = (
    isWeeklyQuiz(parent)
      ? QUIZ_STAGES
      : !format
      ? ASSIGNMENT_STAGES
      : parent.kind === "EXAM"
        ? EXAM_STAGES[format]
        : REPORT_STAGES
  )[lang];
  // "Nộp báo cáo" is written, not "viết nộp báo cáo".
  const title = parent.title.replace(/^(nộp|submit)\s+/i, "");
  const size = prepSize(parent);
  if (count === 1 && !done) {
    if (size.workMinutes > size.maxSit) return [`Speedrun ${title}`];
    // A chore has no stages: "Làm điểm danh" says less than its own title.
    if (size.workMinutes === SIT_MIN) return [parent.title];
  }
  return spreadSteps(stages, done + count).slice(done).map((s) => s.replace("{t}", () => title));
}

/** `count` titles from `steps`, spread evenly in order: a lone sitting takes the first step. */
export function spreadSteps(steps: string[], count: number): string[] {
  return Array.from(
    { length: count },
    (_, i) => steps[Math.floor(((i + 0.5) * steps.length) / count)],
  );
}
