// "chuẩn bị cho họp nhóm", "ôn thi CSDL", "làm slide trước buổi họp": the saved event a task prepares for, and the deadline it gives.
import type { ReaderItem } from "@/shared";
import { matches } from "@/lib/find";
import { fold } from "@/lib/fold";
import type { Session } from "../generated/prisma";

export type Target = Pick<Session, "id" | "type" | "title" | "location" | "scheduledStartTime" | "deadline" | "completedAt" | "prepForSessionId">;

/** Words that say the task is preparation, at its start. "Ôn" is for an exam unless a class or another word is named. */
const PREP = /^(?:(chuan bi|xem truoc|soan bai|prep(?:are)?|get ready)|on(?: tap| bai| lai| thi)?|revise|review|study)(?![a-z])\s*/;
/** What the task is for, after its own words: "mua bánh cho sinh nhật", "làm slide trước buổi họp". */
const FOR = /(?<![a-z])(?:cho|truoc|for|before)(?![a-z])\s*(?!khi(?![a-z]))/g;
const FILL = new Set(["ngay", "ky", "ki", "buoi", "cuoc", "mon", "cai", "the", "bai", "gio", "cho", "truoc", "khi", "my", "a", "an", "for", "before", "to", "sap", "toi"]);
/** Words that name an exam, folded. */
export const EXAM_WORD = /(?<![a-z])(?:thi|ktra|kiem tra|exam|midterm|final|giua k[yi]|cuoi k[yi])(?![a-z])/;
const EXAM = new RegExp(EXAM_WORD, "g");
const CLASS = /(?<![a-z])(?:tiet|lop|buoi hoc|gio hoc|class|lecture)(?![a-z])/g;

const wordsOf = (s: string) => (s.match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !FILL.has(w));
/** When preparation must be over: the start, or an assignment's own deadline. */
const dueOf = (x: Target) => ((x.type === "ASSIGNMENT" && x.deadline) || x.scheduledStartTime)?.getTime() ?? NaN;

/** The events a task's words name, the nearest first. */
export function namedBy(title: string, evidence: string, rows: Target[], now: number): Target[] {
  const f = fold(title).text.trim(), prep = PREP.exec(f);
  // the reader leaves "trước" out of a title, so the words after it come from what was typed, less the time words
  const typed = fold(evidence).text, inTitle = new Set(wordsOf(f));
  const after = [...f.matchAll(FOR)].at(-1), before = after ? undefined : [...typed.matchAll(FOR)].at(-1);
  const said = after
    ? f.slice(after.index + after[0].length)
    : before
      ? wordsOf(typed.slice(before.index + before[0].length)).filter((w) => inTitle.has(w)).join(" ")
      : prep
        ? f.slice(/^on thi/.test(prep[0]) ? 3 : prep[0].length)
        : "";
  if (!said) return [];
  const exam = EXAM.test(said), lesson = !exam && CLASS.test(said);
  EXAM.lastIndex = CLASS.lastIndex = 0;
  const words = wordsOf(said.replace(EXAM, " ").replace(CLASS, " "));
  const any = !!prep?.[1] || !!after || !!before;
  const open = rows
    .filter((x) => x.type !== "HOLIDAY" && !x.completedAt && !x.prepForSessionId && dueOf(x) > now)
    .filter((x) => (exam ? x.type === "EXAM" : lesson ? x.type === "LECTURE" : any || x.type === "EXAM"))
    .sort((a, b) => dueOf(a) - dueOf(b));
  if (!words.length) return exam || lesson ? open : [];
  const hit = (ws: string[]) =>
    open.filter((x) => matches({ session: { title: x.title, location: null, completedAt: null } as never, kind: "plan", start: 0, end: 0 }, { words: ws, types: [], due: false, repeat: false }, now));
  // One bare word names an event only beside a word that says so: "quà cho mẹ" is not for "Đón mẹ".
  const least = prep || exam || lesson ? 1 : 2;
  for (let i = 0; i < words.length; i++) {
    const ws = words.slice(i);
    // Dropping words from the front needs two left, or "chuẩn bị đồ ăn" would name any "ăn".
    if (ws.length < (i && !exam && !lesson ? 2 : least) || (ws.length === 1 && ws[0].length < 3)) break;
    const xs = hit(ws);
    if (xs.length) return xs;
  }
  return [];
}

/**
 * The item tied to the event it names. With no deadline said, or the event's own day or hour said, it is due when the
 * event starts. A nearer time said is when to do it ("tối nay chuẩn bị cho họp nhóm") and stays.
 */
export function preparing(item: ReaderItem, rows: Target[], now: number, stamp: (ms: number) => string): ReaderItem {
  if (item.rrule || (item.type !== "TASK" && item.type !== "DND")) return item;
  const xs = namedBy(item.title, item.evidence, rows, now);
  if (!xs.length) return item;
  const at = (x: Target) => stamp(dueOf(x));
  const tie = (x: Target, over: Partial<ReaderItem>): ReaderItem => ({ ...item, ...over, prepFor: { id: x.id, title: x.title, type: x.type, startsAt: new Date(dueOf(x)).toISOString() } });
  const ends = (x: Target) => ({ type: "TASK" as const, startsAt: undefined, deadline: at(x), inferred: item.inferred.filter((k) => k !== "deadline") });
  if (item.startsAt) {
    const x = xs.find((x) => at(x) === item.startsAt);
    return x ? tie(x, ends(x)) : item;
  }
  // a guessed end is a whole day away or more; "tối nay" guesses only the hour the evening ends
  const said = item.inferred.includes("deadline") && item.deadline?.endsWith("23:59") ? undefined : item.deadline;
  if (!said) return tie(xs[0], ends(xs[0]));
  const same = xs.find((x) => at(x).slice(0, 10) === said.slice(0, 10) && at(x) < said);
  if (same) return tie(same, { ...ends(same), windows: undefined, clocks: undefined, days: undefined, notBefore: undefined });
  const later = xs.find((x) => at(x) >= said);
  return later ? tie(later, {}) : item;
}
