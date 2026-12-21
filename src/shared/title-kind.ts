import { normHoliday } from "./holiday";
import type { SessionType } from "./task";

/** Title kind, detected from a session title within its session type. */
export type TitleKind =
  // LECTURE
  | "LAB"
  | "SEMINAR"
  | "LANGUAGE"
  | "MATH"
  | "CODE"
  | "SCIENCE"
  // ASSIGNMENT
  | "REPORT"
  | "ESSAY"
  | "PROJECT"
  | "PRESENT"
  | "QUIZ"
  // EXAM
  | "MIDTERM"
  | "FINAL"
  | "ORAL"
  | "RETAKE"
  // DND
  | "SLEEP"
  | "MEAL"
  | "COMMUTE"
  | "WORK"
  | "GYM"
  | "MEET"
  | "HEALTH"
  // TASK
  | "STUDY"
  | "READ"
  | "WRITE"
  | "SHOP"
  | "CALL"
  | "CLEAN"
  | "COOK";

/**
 * Per session type. First match wins, so specific rules come before generic ones.
 * Patterns run on `normHoliday` output: lowercase ASCII words, no diacritics.
 */
const LANGUAGE = /\btieng (?:anh|nhat|han|phap|duc|trung)\b|\bngoai ngu\b|\banh van\b|\b(?:english|japanese|korean|french|german|ielts|toeic|jlpt)\b/;
const GYM = /\bgym\b|\btap luyen\b|\bchay bo\b|\bworkout\b|\bwork out\b|\bfitness\b|\byoga\b|\bjogging\b/;

const RULES: Partial<Record<SessionType, ReadonlyArray<readonly [TitleKind, RegExp]>>> = {
  LECTURE: [
    ["LAB", /\bthuc hanh\b|\blab\b/],
    ["SEMINAR", /\bseminar\b|\bthao luan\b/],
    ["LANGUAGE", LANGUAGE],
    ["MATH", /\bgiai tich\b|\bdai so\b|\bxac suat\b|\btoan\b|\bmath(?:s|ematics)?\b|\bcalculus\b|\balgebra\b|\bstatistics\b/],
    ["CODE", /\blap trinh\b|\bprogramming\b|\bcoding\b|\bcode\b|\bpython\b|\bjava(?:script)?\b/],
    ["SCIENCE", /\bvat ly\b|\bhoa hoc\b|\bkhoa hoc\b|\bphysics\b|\bchemistry\b|\bbiology\b|\bscience\b/],
  ],
  ASSIGNMENT: [
    ["REPORT", /\bbao cao\b|\bnop bai\b|\breport\b/],
    ["ESSAY", /\btieu luan\b|\bessay\b/],
    ["PROJECT", /\bdo an\b|\bbai tap lon\b|\bproject\b|\bluan van\b|\bthesis\b|\bcapstone\b/],
    ["PRESENT", /\bthuyet trinh\b|\bpresent(?:ation)?\b/],
    ["QUIZ", /\bquiz\b|\bkiem tra nhanh\b/],
  ],
  EXAM: [
    ["RETAKE", /\bthi lai\b|\bretake\b|\bresit\b/],
    ["MIDTERM", /\bgiua ky\b|\bmidterm\b/],
    ["FINAL", /\bcuoi ky\b|\bfinals?\b/],
    ["ORAL", /\bvan dap\b|\boral\b/],
    // Any other exam is read as a final.
    ["FINAL", /\bthi\b|\bexam\b/],
  ],
  DND: [
    ["SLEEP", /\bngu\b|\bsleep\b|\bnap\b/],
    ["MEAL", /\ban (?:sang|trua|toi|com|vat)\b|\bbua (?:an|sang|trua|toi)\b|\bmeal\b|\blunch\b|\bdinner\b|\bbreakfast\b/],
    ["COMMUTE", /\bxe buyt\b|\bdi chuyen\b|\bdi lai\b|\bcommute\b|\bbus\b|\bxe om\b/],
    ["GYM", GYM],
    ["WORK", /\blam them\b|\blam viec\b|\bdi lam\b|\bca (?:sang|toi|dem|trua)\b|\bwork\b|\bshift\b|\bpart time\b/],
    ["MEET", /\bgap go\b|\bgap ban\b|\bgap nhau\b|\bmeet\b|\bmeetup\b|\bhang ?out\b/],
    ["HEALTH", /\bkham (?:benh|rang|suc khoe|tong quat)\b|\bbac si\b|\bnha si\b|\bbenh vien\b|\bsuc khoe\b|\bdentist\b|\bdoctor\b|\bclinic\b|\bhospital\b|\bhealth\b|\bcheck ?up\b/],
  ],
  TASK: [
    // A language goes before study, so "Ôn Anh văn" is a language sitting.
    ["LANGUAGE", LANGUAGE],
    ["GYM", GYM],
    ["STUDY", /^on\b|\bon (?:bai|tap|thi)\b|\bhoc bai\b|\bstudy\b|\brevise\b|\bflashcards?\b/],
    ["READ", /\bdoc\b|\bread(?:ing)?\b/],
    ["WRITE", /\bviet\b|\bnhat ky\b|\bban nhap\b|\bdiary\b|\bjournal\b|\bwrite\b|\bdraft\b/],
    ["SHOP", /\bmua\b|\bshop(?:ping)?\b|\bbuy\b|\bgrocer(?:y|ies)\b|\bdi cho\b|\bsieu thi\b/],
    ["CALL", /\bgoi\b|\bcall\b|\bphone\b/],
    ["CLEAN", /\bdon (?:phong|nha|dep)\b|\bclean(?:ing)?\b|\bgiat\b|\blau nha\b/],
    ["COOK", /\bnau\b|\bcook(?:ing)?\b/],
  ],
};

/** Kind of a session title, or `null` when no keyword of its type matches. */
export function titleKind(type: SessionType, title: string): TitleKind | null {
  const t = normHoliday(title);
  // A prep sitting is a TASK named after its assignment, so it takes the assignment kinds too.
  const rules = type === "TASK" ? [...RULES.TASK!, ...RULES.ASSIGNMENT!] : RULES[type];
  return rules?.find(([, re]) => re.test(t))?.[0] ?? null;
}
