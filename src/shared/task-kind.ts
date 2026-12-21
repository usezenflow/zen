import { normHoliday } from "./holiday";
import type { TaskKind } from "./placement";
import type { SessionType } from "./task";

/** Patterns run on `normHoliday` output: lowercase ASCII words, no diacritics. */
const EXAM =
  /\bon thi\b|\bthi\b|\bkiem tra\b|\bexam\b|\bmidterm\b|\bfinal\b|\bquiz\b/;
const WORK = /\blam them\b|\bca lam\b|\bwork\b|\bshift\b|\bmeeting\b|\bhop\b/;
const SOCIAL =
  /\bdi choi\b|\bban be\b|\bhen ho\b|\bsinh nhat\b|\bparty\b|\bdate\b|\bfriends?\b|\bhang ?out\b/;
const PERSONAL =
  /\bgym\b|\btap luyen\b|\btap the duc\b|\bmua\b|\bshop(?:ping)?\b|\bdon dep\b|\bclean\b|\bnau\b|\bcook\b|\bcall\b|\bkham\b|\bdoctor\b/;

/** Kind of a task from its title, type and prep parent. First match wins. */
export function taskKindOf(
  title: string,
  type: SessionType,
  prepParentType?: SessionType,
): TaskKind {
  const t = normHoliday(title);
  if (prepParentType === "EXAM" || EXAM.test(t)) return "EXAM_PREP";
  if (type === "ASSIGNMENT") return "STUDY";
  if (WORK.test(t)) return "WORK";
  if (SOCIAL.test(t)) return "SOCIAL";
  if (PERSONAL.test(t)) return "PERSONAL";
  return "STUDY";
}
