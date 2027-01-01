/** `/nlu/*` on the phone: zen's rule reader in place of zenflow's language model. It reads with what the app knows:
 *  the student's classes and exams (for "the day of my Calculus class") and their marks (a weak course gets longer prep). */
import type { EditFields, ReaderItem, ReaderResult, ReaderSource, SittingsEdit, ReaderWC, ReadRequest, EditRequest, SessionWindow } from "@/shared";
import { MAX_SERIES_ROWS, prepDue, SESSION_WINDOWS } from "@/shared";
import { editItem, wordsOf } from "@/lib/capture/edit-item";
import { addClassLog, affinityOf, classMults, type ClassLogs, prepMult } from "@/zen/lib/nlu/context";
import { frameOf } from "@/zen/lib/nlu/frame";
import { affinityOf as courseMult } from "@/zen/lib/nlu/reader/assemble";
import { sizeOf } from "@/zen/lib/nlu/size";
import { intentOf } from "@/zen/lib/nlu/intent";
import { fold } from "@/zen/lib/nlu/reader/fold";
import { findMentions } from "@/zen/lib/nlu/reader/mentions";
import { read } from "@/zen/lib/nlu/reader/reader";
import { addDaysTo, repeatDaysOf, repeatEnd, spanEnd, weekdayOfDay } from "@/zen/lib/nlu/reader/repeat";
import { repair, THIS_WEEK } from "@/zen/lib/nlu/reader/repair";
import { MINUTES, unshort } from "@/zen/lib/nlu/reader/short";
import { BETWEEN, type SaidSittings, sittingsIn } from "@/zen/lib/nlu/reader/sittings";
import type { CalDay } from "@/zen/lib/nlu/reader/daypick";
import type { ParsedMarks } from "@/zen/lib/dlu/parse/student";
import * as kv from "@/zen/lib/store";
import type { Session } from "./generated/prisma";
import type { Extension, Route, Server } from "./index";
import { LOCAL_USER_ID } from "./index";
import { EXAM_WORD, preparing } from "./prep/named";
import { fitSize, prepSize } from "./prep/sizing";
import { SCAN_CAP_DAYS } from "./scheduler/constants";
import { expandRrule } from "./scheduler/recurrence";

const VN = 7 * 3600_000; // the app's clock is Vietnam's, a flat UTC+7
const wall = (ms: number) => new Date(ms + VN);
const dateOf = (ms: number) => wall(ms).toISOString().slice(0, 10);
const minOf = (ms: number) => { const d = wall(ms); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
export const refOf = (ms: number): ReaderWC => { const d = wall(ms); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes() }; };

/** The next `days` local days, each with its classes and exams. */
export function calendarOf(rows: Pick<Session, "type" | "title" | "scheduledStartTime" | "durationMinutes">[], now: number, days = 14): CalDay[] {
  const fixed = rows.filter((r) => (r.type === "LECTURE" || r.type === "EXAM") && r.scheduledStartTime);
  return Array.from({ length: days }, (_, i) => {
    const date = dateOf(now + i * 86400_000), on = fixed.filter((r) => dateOf(r.scheduledStartTime!.getTime()) === date);
    return {
      date,
      classes: on.filter((r) => r.type === "LECTURE").map((r) => ({ title: r.title, start: minOf(r.scheduledStartTime!.getTime()), end: minOf(r.scheduledStartTime!.getTime() + r.durationMinutes * 60_000) })),
      exams: on.filter((r) => r.type === "EXAM").map((r) => ({ title: r.title, start: minOf(r.scheduledStartTime!.getTime()) })),
    };
  });
}

export async function marks(): Promise<ParsedMarks | null> {
  const raw = await kv.kvGet("marks").catch(() => null);
  try { return raw ? (JSON.parse(raw) as ParsedMarks) : null; } catch { return null; }
}

/** "thi giải tích 25/11 và ôn giải tích 4 tiếng": the exam and the study are two parts, as with a comma. Same length, so offsets hold. */
const ownPrep = (text: string) => (/(?:^|[\s,])(?:thi|kiểm tra|kiem tra)\s/iu.test(text) ? text.replace(/\s(?:và|va)(?=\s+(?:ôn|on)\s)/giu, (m) => `,${" ".repeat(m.length - 1)}`) : text);

/** An exam read with the student's own "ôn 4 tiếng" gets that length for its prep, not a second prep. */
function onePrep<T extends { prep?: boolean; type: string; title: string; durationMinutes?: number; sittingMinutes?: number; inferred: string[] }>(items: T[]): T[] {
  const exams = items.filter((i) => i.type === "EXAM"), preps = items.filter((i) => i.prep);
  if (exams.length !== 1 || preps.length !== 1) return items;
  const subject = fold(exams[0].title).text.replace(/^(?:thi|kiem tra|exam)\s+/, "").trim();
  const own = items.filter((i) => {
    const m = !i.prep && i.type === "PLAN" && i.durationMinutes ? /^on(?: tap| thi| bai)*(?:\s+(.*))?$/.exec(fold(i.title).text.trim()) : null;
    return !!m && (!m[1] || /^(?:do|truoc(?: do)?)$/.test(m[1]) || m[1] === subject);
  });
  if (own.length !== 1) return items;
  const { durationMinutes, sittingMinutes } = own[0];
  return items.filter((i) => i !== own[0]).map((i) => (i.prep ? { ...i, durationMinutes, sittingMinutes, inferred: i.inferred.filter((k) => k !== "durationMinutes") } : i));
}

const CLOCK_WORD = "\\d{1,2}\\s*(?:h|g|gio|:)\\s*\\d{0,2}(?:\\s+(?:sang|trua|chieu|toi))?";
const DAY_SAID = "(?:t[2-7]|thu\\s*[2-7]|cn|chu nhat|mai|ngay mai|ngay kia)(?:\\s+tuan (?:sau|nay|toi))?|tuan sau";
const SPAN_SAID = "(?:\\d+(?:[.,]\\d+)?|nua|mot|hai|ba)\\s*(?:phut|p|['‘’′]|tieng|gio|h)(?:\\s*(?:ruoi|\\d{1,2}))?";
/** A clause that only changes what stands before it: "thêm 30p", "dời sang 10h", "thêm t7". "thêm 2 quả trứng" is not one. */
const CHANGE = new RegExp(`^(?:(?:them|bot|giam|cong|tang|keo dai|rut ngan)(?: them)?\\s+${SPAN_SAID}(?: nua)?|(?:doi|lui|chuyen|hoan)(?: (?:sang|den|qua|thanh|lai|vao))*\\s+(?:${CLOCK_WORD}|${DAY_SAID}|${SPAN_SAID})|(?:them|bo)\\s+(?:${DAY_SAID}))$`);
const BARE_CLOCK = new RegExp(`^${CLOCK_WORD}$`);

/** "viết luận 6 tiếng trước cn, thêm 1 giờ, tối, ở nhà": the item, then what changes on it. Undefined when no clause is a change. */
function changesIn(text: string): { head: string; changes: string[] } | undefined {
  const parts = text.trim().includes("\n") ? [] : text.split(",").map((p) => p.trim());
  const said = parts.map((p) => fold(p).text.trim());
  let at = said.findIndex((p, i) => i > 0 && CHANGE.test(p));
  if (at < 0) return undefined;
  while (at > 1 && BARE_CLOCK.test(said[at - 1])) at--;
  return { head: parts.slice(0, at).join(", "), changes: parts.slice(at).filter(Boolean) };
}

/** `item` with each change made in turn, as the add screen would; undefined when one of them is not understood. */
function withChanges(item: ReaderItem, changes: string[], req: ReadRequest, now: number): ReaderItem | undefined {
  const ref = req.ref ?? refOf(now), at = new Date(ref.y, ref.m - 1, ref.d, ref.h, ref.mi);
  for (const text of changes) {
    const from = (item.startsAt ?? item.notBefore ?? ISO(ref)).slice(0, 10);
    const days = item.rrule ? expandRrule(item.rrule, new Date(from), new Date(from), new Date(Date.parse(from) + MAX_SERIES_ROWS * 86400_000), "UTC").map((d) => d.toISOString().slice(0, 10)) : [];
    const { words, days: on } = wordsOf(text, item, days, at);
    const fields = words.rest ? editFields({ ...req, text: words.rest, title: item.title }, now) : {};
    const next = editItem(item, words, on ? { ...fields, days: on } : fields, days, at);
    if (!next) return undefined;
    item = next;
  }
  return item;
}

/** Study for an exam that already has its plan is one more sitting. */
const EXTRA_SITTING = 90;
/** Newest tasks of the student's own that their lengths are learned from. */
const LEARNED_PLANS = 200;

/** How far the student's own lengths run from the reader's guesses, per class: read from their tasks, nothing stored. */
async function lengthMults(s: Server, now: number, affinity: Map<string, number>): Promise<Record<string, number>> {
  const rows = await s.prisma.session.findMany({ where: { userId: LOCAL_USER_ID, source: "USER", deleted: false, type: { in: ["TASK", "ASSIGNMENT"] } }, orderBy: { createdAt: "desc" } });
  const plans = new Map<string, Session[]>();
  for (const r of rows) {
    if (r.prepForSessionId) continue; // sized by the exam, not by a guess
    const key = r.seriesId ?? r.planGroupId ?? r.id, plan = plans.get(key);
    if (plan) plan.push(r);
    else plans.set(key, [r]);
  }
  const seen: [cls: string, ratio: number][] = [];
  for (const plan of plans.values()) {
    if (seen.length >= LEARNED_PLANS) break;
    // evidence: a length the student said or corrected, or a task they finished (rows from before `guessed` carry neither value)
    const stated = plan.find((r) => r.guessed === false), done = plan[0].seriesId ? plan.find((r) => r.completedAt) : plan.every((r) => r.completedAt) ? plan[0] : undefined;
    const row = stated ?? done;
    if (!row || EXAM_WORD.test(fold(row.title).text)) continue;
    const f = frameOf(row.title);
    if (!f.cls) continue;
    const plain = sizeOf(f, { now, prep: courseMult(affinity, row.title) });
    const minutes = row.seriesId || plain.shape === "practice" ? row.durationMinutes : plan.reduce((n, r) => n + r.durationMinutes, 0);
    seen.push([f.cls, minutes / plain.total]);
  }
  // oldest first: the log keeps the newest of each class
  return classMults(seen.reduceRight<ClassLogs>((logs, [cls, ratio]) => addClassLog(logs, cls, ratio), {}));
}

type Read = ReturnType<typeof read>["items"][number];

/** Each exam and the study items the reader made for it (they quote the same words) share an `examKey`. */
function keyed(items: Read[]): (Read & { examKey?: string })[] {
  const exams = items.filter((i) => i.type === "EXAM");
  return items.map((i) => {
    if (i.type === "EXAM") return { ...i, examKey: `e${exams.indexOf(i)}` };
    const own = i.prep ? exams.filter((x) => x.evidence === i.evidence) : [];
    const exam = own.find((x) => i.title.includes(x.title)) ?? own[0];
    return exam ? { ...i, examKey: `e${exams.indexOf(exam)}` } : i;
  });
}

/** "trước 20/11", "trước thứ 6": a deadline that names a day to be done before. Folded. */
const BEFORE_DAY = /(?<![a-z])(?:truoc|trc|before) (?:ngay |hom )?(?:\d{1,2}[/.-]\d|mai(?![a-z])|mot(?! (?:tuan|thang|ngay|buoi|hom|gio|tieng))(?![a-z])|thu |t[2-7](?!\d)|chu nhat|cn(?![a-z]))/;

/** Study due "before" a day is due the day before it: the exam is that day. */
function dayBefore(item: ReaderItem, now: number): ReaderItem {
  if (!item.deadline?.endsWith("23:59") || !item.inferred.includes("deadline") || !BEFORE_DAY.test(fold(item.evidence).text)) return item;
  const before = dateOf(msOfStamp(item.deadline) - 86400_000);
  return before < dateOf(now) ? item : { ...item, deadline: `${before} 23:59` };
}

const msOfStamp = (stamp: string) => Date.parse(`${stamp.replace(" ", "T")}:00Z`) - VN;

/**
 * A guessed length of exam study is the size the app plans a synced exam with: the credits and format of the exam it
 * names and the student's marks, fitted to the time left. `exam` is the one read beside it: study made for it also
 * starts no sooner than a synced exam's would.
 */
async function studySize(s: Server, item: ReaderItem, exam: ReaderItem | undefined, events: Session[], mult: (title: string) => number, now: number): Promise<ReaderItem> {
  if (item.type !== "TASK" || item.rrule) return item;
  const guessed = item.inferred.includes("durationMinutes");
  if (!guessed && !exam) return item;
  const named = !exam && item.prepFor?.type === "EXAM" ? events.find((e) => e.id === item.prepFor!.id) : undefined;
  if (named && (await s.prisma.session.count({ where: { userId: LOCAL_USER_ID, deleted: false, prepForSessionId: named.id } })))
    return { ...item, durationMinutes: EXTRA_SITTING, sittingMinutes: EXTRA_SITTING };
  const title = exam?.title ?? named?.title ?? item.title;
  if (!exam && !named && !EXAM_WORD.test(fold(title).text)) return item;
  const start = exam?.startsAt ? msOfStamp(exam.startsAt) : named?.scheduledStartTime?.getTime();
  const due = start !== undefined ? prepDue(new Date(start), new Date(now)).getTime() : item.deadline ? msOfStamp(item.deadline) : undefined;
  if (due === undefined || due <= now) return item;
  const unit = named?.scheduleStudyUnitId;
  const section = unit ? await s.prisma.portalSection.findUnique({ where: { scheduleStudyUnitId: unit }, select: { credits: true, examFormat: true } }) : null;
  const size = fitSize(prepSize({ kind: "EXAM", title, ...section, mult: mult(title) }), Math.floor((due - now) / 60_000));
  const from = exam && start !== undefined && !item.notBefore ? start - size.startDays * 86400_000 : 0;
  return {
    ...item,
    ...(from > now && { notBefore: `${dateOf(from)} 00:00` }),
    ...(guessed && { durationMinutes: size.workMinutes, sittingMinutes: Math.min(size.maxSit, size.workMinutes) }),
  };
}

async function readWith(s: Server, req: ReadRequest, now = Date.now()): Promise<ReaderResult> {
  const rows = await s.prisma.session.findMany({ where: { userId: LOCAL_USER_ID, deleted: false, type: { in: ["LECTURE", "EXAM"] }, scheduledStartTime: { gte: new Date(now - 86400_000), lte: new Date(now + 15 * 86400_000) } } });
  const events = await s.prisma.session.findMany({ where: { userId: LOCAL_USER_ID, deleted: false, completedAt: null, scheduledStartTime: { gte: new Date(now), lte: new Date(now + SCAN_CAP_DAYS * 86400_000) } } });
  const grades = await marks();
  const affinity = affinityOf(grades?.marks ?? []), classMult = await lengthMults(s, now, affinity);
  const stamp = (ms: number) => `${dateOf(ms)} ${wall(ms).toISOString().slice(11, 16)}`;
  const text = String(req.text ?? "").slice(0, 5000);
  const readText = (raw: string) => read(raw, { ref: req.ref ?? refOf(now), source: req.source ?? "typed", hint: req.hint, calendar: calendarOf(rows, now), affinity, classMult });
  const typed = req.source === undefined || req.source === "typed" || req.source === "voice";
  const full = readText(typed ? ownPrep(text) : text);
  const r = { ...full, items: typed ? onePrep(full.items) : full.items };
  // zen marks a prep it sized with `prep: true`; on the wire `prep` is a model-written plan, which the rule reader has none of
  const wire = (items: typeof r.items): Promise<ReaderItem[]> => {
    const out = keyed(items).map(({ prep, type, windows, ...it }) => {
      const item: ReaderItem = { ...it, type: type === "PLAN" ? "TASK" : type === "BUSY" ? "DND" : type, windows: windowsOf(windows) };
      // study for an exam read beside it is that exam's, not a saved event's
      return { item: it.examKey && type !== "EXAM" ? item : preparing(item, events, now, stamp), study: prep || it.cls === "exam_review" };
    });
    const mult = prepMult(grades);
    return Promise.all(out.map(({ item: read, study }) => {
      if (!study) return read;
      const item = dayBefore(read, now);
      const beside = out.filter((x) => item.examKey && x.item.examKey === item.examKey);
      const exam = beside.find((x) => x.item.type === "EXAM")?.item;
      // a report and slides for one exam split its work the reader's way
      return exam && beside.length > 2 ? item : studySize(s, item, exam, events, mult, now);
    }));
  };
  const split = typed ? changesIn(text) : undefined;
  const head = split && onePrep(readText(ownPrep(split.head)).items);
  // the changes are about the item said last
  const said = split && head?.filter((i) => !i.prep).sort((a, b) => split.head.indexOf(b.evidence) - split.head.indexOf(a.evidence))[0];
  const changed = split && said && withChanges((await wire([said]))[0], split.changes, req, now);
  const out = changed ? (await wire(head!)).map((i, at) => (head![at] === said ? { ...changed, examKey: i.examKey } : i)) : await wire(r.items);
  return { ...r, mentions: r.mentions.filter((m): m is typeof m & { kind: Exclude<typeof m.kind, "dur"> } => m.kind !== "dur"), items: out };
}

// zen's DAWN is zenflow's EARLY_MORNING, its EVENING zenflow's NIGHT
const WINDOW: Record<string, SessionWindow> = { DAWN: "EARLY_MORNING", EVENING: "NIGHT" };
const windowsOf = (ws?: string[]): SessionWindow[] | undefined => ws && [...new Set(ws.map((w) => WINDOW[w] ?? w).filter((w): w is SessionWindow => (SESSION_WINDOWS as readonly string[]).includes(w)))];
const minutesOf = (stamp: string) => Number(stamp.slice(11, 13)) * 60 + Number(stamp.slice(14, 16));

/** An amount in folded text: "30 phut", "1 tieng ruoi", "1h30", "2 ngay", "nua tieng". */
const AMOUNT = "(\\d+(?:[.,]\\d+)?|nua|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)\\s*(phut|p|minutes?|mins?|tieng|gio|h|hours?|hrs?|ngay|days?|tuan|weeks?)(?:\\s*(ruoi|\\d{1,2})(\\s*(?:phut|p))?)?";
const NUM_WORD = ["nua", "mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"];
interface Amount { minutes: number; days?: number; /** "3h", "3 gio", "1h30": also how a clock is written. */ clock: boolean }
function amountOf([num, unit, more, moreUnit]: (string | undefined)[]): Amount | undefined {
  const w = NUM_WORD.indexOf(num!), n = w < 0 ? parseFloat(num!.replace(",", ".")) : w || 0.5;
  if (/^(?:ngay|day|tuan|week)/.test(unit!)) return more || !Number.isInteger(n) ? undefined : { minutes: 0, days: /^(?:tuan|week)/.test(unit!) ? n * 7 : n, clock: false };
  if (/^(?:p|min)/.test(unit!)) return more ? undefined : { minutes: Math.round(n), clock: false };
  return { minutes: Math.round(n * 60) + (more === "ruoi" ? 30 : +(more ?? 0)), clock: /^(?:h|gio)$/.test(unit!) && !moreUnit };
}
const whole = (lead: string, tail = "") => new RegExp(`^${lead}${AMOUNT}${tail}$`);
const EARLIER = whole("(?:(?:doi|chuyen|day|len lich|toi|move)\\s+)?(?:som(?:\\s+hon)?(?:\\s+len)?|len)\\s+");
const LATER = whole("(?:(?:doi|chuyen|day|move|toi)\\s+)?(?:lui|hoan|tre|muon|doi|day|chuyen|lai|xuong|push(?:\\s+back)?|postpone|delay|move)(?:\\s+(?:lai|xuong|lui|tre|muon|sau|by))?(?:\\s+hon)?(?:\\s+them)?\\s+");
const AFTER_AMOUNT = whole("(?:(?:doi|chuyen|move|start)\\s+)?", "\\s+(som|earlier|tre|muon|later)(?:\\s+hon)?");
const BEHIND = whole("sau\\s+"), BEHIND_END = whole("", "\\s+sau");
const LONGER = whole("(?:\\+|(?:them|tang(?:\\s+them)?|keo dai(?:\\s+them)?|dai them|extend(?:\\s+by)?|add|lengthen(?:\\s+by)?)\\s)\\s*");
const SHORTER = whole("(?:-|(?:giam|bot|rut(?:\\s+ngan)?|cat|shorten|reduce|cut)(?:\\s+(?:di|bot|by))?\\s)\\s*");
const LENGTH = whole("(?:(?:giam|bot|rut(?:\\s+ngan)?|tang|keo dai|doi|make it|lam|shorten|extend)\\s+)?(?:(?:chi con|chi|con|only|dai|thanh|len|xuong(?:\\s+con)?|trong|den|to|for)\\s+)?");
const EXTEND_DUE = whole("(?:gia han|lui han|keo dai han|extend (?:the )?deadline)(?:\\s+(?:them|by))?\\s+");
/** English edit words as the Vietnamese the reader has whole rules for; "thu 6" is thứ 6, so "Thu" is a day only away from one digit. */
const EN_DAYS: [string, string][] = [["mon(?:day)?", "thứ 2"], ["tue(?:s(?:day)?)?", "thứ 3"], ["wed(?:nesday)?", "thứ 4"], ["thu(?:rs?(?:day)?)?", "thứ 5"], ["fri(?:day)?", "thứ 6"], ["sat(?:urday)?", "thứ 7"], ["sun(?:day)?", "chủ nhật"]];
const EN_EDIT: [RegExp, string][] = [
  ...EN_DAYS.flatMap(([en, vi]): [RegExp, string][] => [[new RegExp(`(?<!\\p{L})next ${en}(?!\\p{L})`, "giu"), `${vi} tuần sau`], [new RegExp(`(?<!\\p{L})${en}(?!\\p{L})(?!\\s*[2-7](?![\\d:h]))`, "giu"), vi]]),
  [/\bearly next week\b/gi, "đầu tuần sau"], [/\bnext week\b/gi, "tuần sau"], [/\b(?:(?:this|the) )?weekend\b/gi, "cuối tuần"], [/\btonight\b/gi, "tối nay"],
  [/\bmorning\b/gi, "sáng"], [/\bafternoon\b/gi, "chiều"], [/\b(?:evening|night)\b/gi, "tối"],
  [/\bin (\d+(?:[.,]\d+)?) (?:hours?|hrs?)\b/gi, "$1 tiếng nữa"], [/\bin (\d+) (?:minutes?|mins?)\b/gi, "$1 phút nữa"],
  [/\bfrom (.+?) to\b/gi, "từ $1 đến"], [/\bbetween (.+?) and\b/gi, "từ $1 đến"], [/(?<!\p{L})or(?!\p{L})/giu, "hoặc"], [/\bbefore\b/gi, "trước"], [/\bafter\b/gi, "sau"],
];
/** "tên là chạy bền", "đặt tên: …", "name study chapter 2". */
const NAME = /^(?:(?:đặt|sửa|đổi|dat|sua|doi)\s+)?(?:tên|ten(?!\s+(?:min|hour|day|week|more))|name|title|call it|rename(?: it)?(?: to)?)(?:\s+(?:là|la|thành|thanh|to|is))?\s*:?\s+(?=\S)/iu;
/** "muộn hơn", "sớm hơn chút": by half an hour, as a person means it. */
const NUDGE = /^(?:(?:doi|chuyen|lui|day|move|a (?:bit|little))\s+)?(?:(?<late>muon|tre|lui(?: lai)?|later)|(?<early>som|earlier))(?:\s+(?:hon|lai|len|xuong|mot|1|chut|ti|xiu|a|bit|little))*$/;
const CLOCKS = /^(?:(?:luc|tu|doi (?:thanh|sang)|from)\s+)?(\d{1,2})\s*(?:h|g|gio|:)\s*(\d{2})?\s*(?:-|den|toi|to)\s*(\d{1,2})\s*(?:h|g|gio|:)\s*(\d{2})?$/;
const END_AT = /^(?:ket thuc|xong|end(?:s|ing)?|finish(?:es)?)(?: luc| at| by| vao| truoc)?\s+(?=\d)/;
/** The end part of a line that also says something else: "mai kết thúc 9:30pm". */
const END_PART = /(?<![a-z])(?:ket thuc|xong|end(?:s|ing)?|finish(?:es)?)(?: luc| at| by| vao)?\s+(?=\d)/;
const CLOCK = "\\d{1,2}(?:(?::\\d{2})?\\s*[ap]m|:\\d{2}|\\s*(?:h|g|giờ|gio)(?:\\s*\\d{2})?(?:\\s*[ap]m)?)(?![\\p{L}\\d])";
const ARROW = "(?:[-=–—]*>|→)";
/** "21" at the end of a line, after an arrow. */
const HOUR = "(?:1?\\d|2[0-4])$";
/** "8pm -> 9:30pm", "8pm to 9:30pm", "19h > 21": a start and an end. */
const FROM_TO = new RegExp(`(?<!\\d)(${CLOCK}(?:\\s*(?:sáng|trưa|chiều|tối))?)[\\s,]*(?:${ARROW}|(?:kết thúc|ket thuc|until|till?|to)(?:\\s+(?:lúc|luc|at))?\\s)\\s*(?=${CLOCK}|${HOUR})`, "giu");
/** "-> 9:30pm" anywhere, "đến 9:30pm" and "until 9:30pm" alone. "tối 8h" and an unaccented "toi 8h" are a start. */
const TO_END = new RegExp(`(?:${ARROW}\\s*(?=${CLOCK}|${HOUR})|^(?:đến|den|tới|until|till?)\\s+(?=${CLOCK}))`, "giu");
/** "8 -> 9:30pm": the start is an hour too, 20:00; "11 -> 1pm" starts at 11:00. */
const BARE_FROM = new RegExp(`^(\\d{1,2})(?=\\s*${ARROW}\\s*(${CLOCK}|${HOUR}))`, "iu");
/** The ways to say an end, as the "8pm-9:30pm" and "kết thúc 9:30pm" the rules below read. */
const spellEnd = (text: string) => unshort(text.replace(BARE_FROM, (_, h: string, to: string) => `${h}${/pm$/i.test(to) && +h % 12 < parseInt(to) % 12 ? "pm" : "h"}`).replace(FROM_TO, "$1-").replace(TO_END, " kết thúc ").trim());
const DUE = /^(?:han(?: chot| nop)?|deadline|dl|due|(?:nop|xong) truoc)(?![a-z])/;
/** The deadline part of a line that also says something else: "chiều mai, hạn hết ngày mai". */
const DUE_PART = /(?<![a-z])(?:han(?: chot| nop)?|deadline|dl|due|(?:nop|xong) truoc)(?![a-z])/;
const nextDay = (day: string, n: number) => new Date(Date.parse(day) + n * 86400_000).toISOString().slice(0, 10);

const REMIND = /^(?:nhac|bao|remind)(?![a-z])/;
const WHEN = new Set(["range", "days", "latest", "windows", "time", "after", "before", "end", "endHalf", "shift"]);

const ISO = (r: ReaderWC) => `${r.y}-${String(r.m).padStart(2, "0")}-${String(r.d).padStart(2, "0")}`;
const DAY_WORD = "(?:(?:thứ\\s*|thu\\s+|t)[2-7]|cn|chủ nhật)";
/** "t3 t5 tuần sau": each day in that week. */
const DAYS_OF_WEEK = new RegExp(`(?<!\\p{L})(${DAY_WORD}(?:(?:\\s*,\\s*|\\s+(?:và\\s+)?)${DAY_WORD})+)\\s+(tuần (?:sau|này|tới)|tuan (?:sau|nay|toi))(?!\\p{L})`, "iu");

/** When, how long and where the sessions of one count go: one edit, or one per part of "tối nay và sáng mai". Undefined when a word is not understood. */
function placesOf(req: EditRequest, { text, weak, ...said }: SaidSittings, now: number): SittingsEdit[] | undefined {
  if (!text) return weak ? undefined : [said];
  text = text.replace(/\s+for\s+(?=\d)/i, ", ");
  const ref = req.ref ?? refOf(now), today = ISO(ref);
  const one = (part: string): EditFields => {
    const week = DAYS_OF_WEEK.exec(part);
    if (week) {
      const days = week[1].match(/(?:thứ\s*|thu\s+|t)[2-7]|cn|chủ nhật/giu)!.map((d) => editFields({ ...req, text: `${d} ${week[2]}` }, now).range?.from);
      const left = part.replace(week[0], " ").trim();
      return { ...(left && editFields({ ...req, text: left }, now)), days: days.filter((d): d is string => !!d).sort() };
    }
    // "đến t6", "trong 2 tuần": any day from today up to then
    const end = repeatEnd(part, ref, true);
    if (end) {
      const left = `${part.slice(0, end.start)} ${part.slice(end.end)}`.replace(/(?:từ|tu|from)\s+(?:giờ|gio|nay|now)/iu, " ").trim();
      const { range, ...more } = left ? editFields({ ...req, text: left }, now) : {};
      return { ...more, range: { from: range?.from ?? today, to: end.until ?? spanEnd(range?.from ?? today, end.span!) } };
    }
    const fields = editFields({ ...req, text: part }, now);
    // "tuần này" is the days left of it
    return /(?<!cuoi )(?<![a-z])tuan nay$|this week$/.test(fold(part).text) ? { ...fields, range: { from: today, to: addDaysTo(today, (7 - weekdayOfDay(today)) % 7) } } : fields;
  };
  const parts = text.split(BETWEEN).filter((p) => p.trim()).map(one);
  const dated = (f: EditFields) => !!(f.range || f.days), timed = (f: EditFields) => f.time !== undefined || !!f.windows;
  const when = parts.every((f) => Object.keys(f).length && Object.keys(f).every((k) => WHEN.has(k)));
  // "8h và 14h mai", "tối nay và sáng mai": as many sessions as parts, each with the day or the time the others say
  if (!said.drop && when && parts.length > 1 && parts.some(timed) && (parts.every(dated) ? (said.n ?? 1) === 1 || said.n === parts.length : parts.every((f) => f.time !== undefined) && (said.n ?? parts.length) === parts.length)) {
    const day = parts.find(dated), time = parts.find(timed)!;
    return parts.map((f) => ({ ...said, n: 1, ...(!timed(f) && time), ...(!dated(f) && { ...(day?.range && { range: day.range }), ...(day?.days && { days: day.days }) }), ...f }));
  }
  let fields = parts.length > 1 ? undefined : parts[0];
  if (!fields) {
    fields = one(text);
    // "tối nay, học lý": a part that says nothing here is not dropped in silence
    if (!fields.days && parts.some((f) => !Object.keys(f).length)) return undefined;
    // "45 phút, ở thư viện": what the whole line does not say is in its parts
    if (parts.every((f) => Object.keys(f).length)) {
      const { range, days, ...more } = Object.assign({}, ...parts) as EditFields;
      fields = { ...more, ...(!dated(fields) && { ...(range && { range }), ...(days && { days }) }), ...fields };
    }
  }
  if (!Object.keys(fields).length || fields.shift || fields.title !== undefined || fields.sittings) return undefined;
  if (weak && !dated(fields) && !fields.windows) return undefined;
  return [{ ...said, ...fields }];
}

/** "thêm 1 buổi tối nay", "bớt 1 buổi t6, 90 phút": the sessions the line adds or takes away, and what it says of the item itself. */
function sittingEdits(req: EditRequest, text: string, now: number): EditFields | undefined {
  const found = NAME.test(text) ? undefined : sittingsIn(unshort(text));
  if (!found) return undefined;
  const sittings = found.said.map((s) => placesOf(req, s, now));
  const own = found.rest ? editFields({ ...req, text: found.rest }, now) : {};
  if (sittings.some((s) => !s) || (found.rest && !Object.keys(own).length)) return found.said.every((s) => s.weak) ? undefined : {};
  return { ...own, sittings: sittings.flatMap((s) => s!) };
}

/** The edits of a line that says several ("chiều mai, hạn 26, 90 phút, ở thư viện"), or undefined when it is one phrase:
 *  a part that says nothing alone ("tên là toán, lý") or two that say the same field ("1 tiếng và 30 phút"). */
function severalEdits(req: EditRequest, text: string, now: number): EditFields | undefined {
  const one = (part: string) => editFields({ ...req, text: part }, now);
  const parts: string[] = [];
  for (const part of text.split(BETWEEN).filter((p) => p.trim())) {
    const last = fold(parts.at(-1) ?? "").text;
    // "nhắc trước 1 tiếng và 10 phút", "hạn 26, 17h": the second belongs to the first
    if ((REMIND.test(last) && whole("").test(fold(part).text)) || (DUE.test(last) && Object.keys(one(part)).join() === "time")) parts.push(`${parts.pop()}, ${part}`);
    else parts.push(part);
  }
  if (parts.length < 2) return undefined;
  const read = parts.map((part) => ({ part, fields: one(part) }));
  if (read.some(({ fields }) => !Object.keys(fields).length)) return undefined;
  // "t2 19h, t4 20h": two days each with a clock of its own is not one edit
  if (read.filter(({ fields }) => fields.time !== undefined && (fields.days || fields.range)).length > 1) return {};
  // the words for when are read together, so "chiều mai, 3h" is 15:00
  const when = read.filter(({ fields }) => Object.keys(fields).every((k) => WHEN.has(k)));
  if (when.length === read.length && !when.some(({ fields }) => fields.shift)) return undefined;
  const rest = read.filter((r) => !when.includes(r)).map((r) => r.fields);
  const moved = when.length > 1 && !when.some(({ fields }) => fields.shift) ? [one(when.map((r) => r.part).join(" "))] : when.map((r) => r.fields);
  const all = [...moved, ...rest], keys = all.flatMap((f) => Object.keys(f));
  return new Set(keys).size === keys.length ? Object.assign({}, ...all) : undefined;
}

/** A place said as a whole line. */
const PLACE: Record<string, string> = { "o nha": "nhà", "o truong": "trường", "at home": "home", online: "online", "qua zoom": "zoom" };
/** A line that is one whole edit of its own: a note, a part of the day or the deadline cleared, "sáng sớm". */
function wholeEdit(req: EditRequest, text: string): EditFields | undefined {
  const folded = fold(text).text;
  if (/^(?:xoa|bo|remove|delete) (?:ghi chu|note)$/.test(folded)) return { note: "" };
  if (/^(?:bo|xoa|khong|no|remove) (?:han|deadline)(?: (?:nop|chot))?$/.test(folded)) return { deadline: "" };
  if (/^(?:bo|xoa|khong|no|remove) (?:buoi )?(?:sang|trua|chieu|toi|dem|morning|afternoon|evening|night)$/.test(folded)) return { windows: [] };
  if (folded === "sang som") return { windows: ["EARLY_MORNING"] };
  // "ở nhà", "qua zoom": the place as a whole line; a move verb with nothing after it says no field
  if (PLACE[folded]) return { location: PLACE[folded] };
  if (/^(?:doi|chuyen|hoan|lui|day|move|reschedule|push|postpone)(?: (?:sang|qua|to))?$/.test(folded)) return {};
  // "thêm ghi chú" adds to the note the item has; any other note replaces it
  const cue = /^((?:them|add) )?(?:ghi chu|note)(?![a-z])\s*:?\s*/.exec(folded);
  if (!cue) return undefined;
  const body = text.slice(fold(text).map[cue[0].length] ?? text.length).trim();
  if (!body) return {};
  const html = `<p>${body.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`;
  return { note: cue[1] ? `${req.note ?? ""}${html}` : html };
}

/** "dài hơn 15p", "shorter by 15 min": a change of length by that much, 30 minutes when no amount is said. */
function compareOf(f: string): number | undefined {
  const m = /^(?:(dai|lau|ngan)\s+hon|(longer|shorter)(?:\s+by)?)(?:\s+(.+))?$/.exec(f);
  if (!m) return undefined;
  const sign = m[1] === "ngan" || m[2] === "shorter" ? -1 : 1;
  if (!m[3]) return 30 * sign;
  const hit = whole("").exec(m[3]), a = hit && amountOf(hit.slice(1));
  return a && !a.days && a.minutes ? sign * a.minutes : undefined;
}

/** "đổi thành ôn lý": a new name when the words after the verb name no field. */
function renamedTo(req: EditRequest, text: string, now: number): EditFields | undefined {
  const m = /^(?:đổi|sửa|doi|sua)\s+(?:tên\s+|ten\s+)?(?:thành|thanh|to)\s+(.+)$/iu.exec(text);
  if (!m) return undefined;
  const name = m[1].trim();
  return Object.keys(editFields({ ...req, text: name }, now)).length ? undefined : { title: name.slice(0, 60) };
}

/** Words that may sit beside a clock in an edit ("dời sang 8h tối", "thôi 10h"); any other word names another task. */
const FILLER = new Set(["doi", "chuyen", "sang", "toi", "den", "thoi", "khoan", "a", "khong", "luc", "o", "vao", "nua", "ngay", "buoi", "hom", "nay", "mai", "bat", "dau", "change", "to", "at", "move", "switch", "set", "make", "it", "start", "from", "until", "till", "by"]);
const namesOther = (title: string) => fold(title).text.replace(/^on bai\s*/, "").split(/\s+/).some((w) => w && !FILLER.has(w));

const SOURCES: ReaderSource[] = ["typed", "voice", "paste", "ocr"];
const validRef = (r: unknown): r is ReaderWC => !!r && typeof r === "object" && [(r as ReaderWC).y, (r as ReaderWC).m, (r as ReaderWC).d].every(Number.isInteger);
/** A body as the readers take it: a text that is not a string is "", a ref that is not a date is now, a note that is not text is none. */
function requestOf<T extends { text?: unknown; ref?: unknown; note?: unknown; source?: unknown }>(body: T): Omit<T, "text" | "ref" | "note" | "source"> & { text: string; source: ReaderSource; ref?: ReaderWC; note?: string | null } {
  const { text, ref, note, source, ...rest } = body;
  return { ...rest, text: typeof text === "string" ? text : "", source: SOURCES.find((x) => x === source) ?? "typed", ref: validRef(ref) ? ref : undefined, note: typeof note === "string" || note === null ? note : undefined };
}

const thisWeek = (text: string) => text.replace(THIS_WEEK, "tuần này");

/** One edit line as the fields it changes: an amount ("lùi 30 phút", "thêm 15 phút"), a new name, or a phrase the reader reads ("mai 3h chiều 90 phút"). */
export function editFields(req: EditRequest, now = Date.now()): EditFields {
  const out: EditFields = {};
  let text = MINUTES.reduce((t, [rule, to]) => t.replace(rule, (...m) => to(m as unknown as RegExpExecArray)), String(req.text ?? "").slice(0, 300).normalize("NFC").trim());
  const own = wholeEdit(req, text);
  if (own) return own;
  const sittings = sittingEdits(req, thisWeek(text), now);
  if (sittings) return sittings;
  // "nghỉ tết", "skip dec 25": a skip never moves the item to that day
  if (/^(?:nghi|skip|bo qua)(?![a-z])/.test(fold(text).text)) return {};
  const several = severalEdits(req, text, now);
  if (several) return several;
  // a date that does not exist ("30/2") is a slip: the nearest real day would be a guess
  if ([...text.matchAll(/(?<![\d/.])(\d{1,2})\/(\d{1,2})(?![\d])/g)].some(([, d, m]) => +m >= 1 && +m <= 12 && +d > new Date(Date.UTC(2024, +m, 0)).getUTCDate())) return {};
  // "0h30" is half past midnight, not half an hour; "2 tuần nữa" is that many days from today
  text = unshort(text).replace(/(?<!\d)0h(?=\d{2}(?!\d))/gi, "00:").replace(/(?<!\d)(\d{1,2}) (?:tuần|tuan) (?:nữa|nua)(?!\p{L})/iu, (_, n: string) => `${+n * 7} ngày nữa`);
  const it = intentOf(text);
  // "dời đến" and "dời lên" are one letter from "đổi tên", but they move
  const named = it?.verb === "rename" && !/^doi (?:den|len)$/.test(fold(it.lead).text) ? it.rest.replace(/^\s*(?:(?:thành|thanh|sang|là|la|to)\s+|:\s*)/i, "").trim() : "";
  if (named) return { title: named.slice(0, 60) };
  if (NAME.test(text)) return { title: text.replace(NAME, "").slice(0, 60) };
  const renamed = renamedTo(req, text, now);
  if (renamed) return renamed;
  text = spellEnd(text);
  text = thisWeek(text);
  text = text.replace(/(?:\s+(?:đi|nhé|nha|giúp|với|luôn|please))+[.!]*$/iu, "").replace(/[.!]+$/, "");
  // "nhắc trước 1 tiếng và 10 phút": read and cut out, so its minutes are never the length
  const f0 = fold(text);
  const rem = new RegExp(`(?<![a-z])(?:khong|bo|tat|xoa)\\s+nhac(?: nho)?(?![a-z])|(?<![a-z])(?:nhac|bao|remind)(?: (?:toi|minh|em|me))?(?: truoc)? ${AMOUNT}(?:\\s*(?:va|,|and)\\s*${AMOUNT})?(?: (?:truoc|before))?(?![a-z])`).exec(f0.text);
  // "nhắc tôi 8h tối" is a clock, not an amount before the start
  if (rem && !(rem[1] && /^(?:h|gio)$/.test(rem[2]) && !/truoc|before/.test(rem[0]))) {
    out.reminders = rem[1] ? [rem.slice(1, 5), rem.slice(5, 9)].flatMap((g) => { const a = g[0] ? amountOf(g) : undefined; return a ? [a.minutes + (a.days ?? 0) * 1440] : []; }) : [0]; // 0 is no reminder; [] would be the default one
    text = `${text.slice(0, f0.map[rem.index])} ${text.slice(f0.map[rem.index + rem[0].length] ?? text.length)}`.replace(/^[\s,;]+|[\s,;]+$/g, "");
    if (!text) return out;
  }
  const f = fold(text).text.replace(/\s+/g, " ");
  if (/^(?:bo|xoa) (?:dia diem|phong|cho)$/.test(f)) return { ...out, location: "" };
  if (/^(?:(?:them|add|xoa|bo) )?(?:note|ghi chu|mo ta)(?![a-z])/.test(f)) return out; // a note's words are no move
  if (/^(?:chi |con |only |chia |thanh |tong )*\w+ (?:buoi|sessions?)(?: thoi| nua)?$/.test(f)) return out; // a count of sittings is no length
  // "chiều mai hạn 26": the move and the deadline are read apart; "gia hạn", "dời hạn" have no move in front
  const folded = fold(text), cue = DUE_PART.exec(folded.text);
  if (cue?.index) {
    const cut = folded.map[cue.index];
    const [head, tail] = [text.slice(0, cut), text.slice(cut)].map((part) => editFields({ ...req, text: part.replace(/^[\s,;]+|[\s,;]+$/g, "") }, now));
    if (Object.keys(head).length && Object.keys(tail).length) return { ...out, ...head, ...tail };
  }
  // "t246", "t3-t5 19h" on one session: any of those days, the next of each
  const on = repeatDaysOf(text, req.ref ?? refOf(now));
  if (on?.byday && on.byday.length > 1 && on.byday.length < 7 && !/(?<![a-z])(?:moi|hang|every|each|lap)(?![a-z])/.test(f)) {
    const r = req.ref ?? refOf(now), day0 = `${r.y}-${String(r.m).padStart(2, "0")}-${String(r.d).padStart(2, "0")}`;
    const left = `${text.slice(0, on.start)} ${text.slice(on.end)}`.replace(/^[\s,;]+|[\s,;]+$/g, "").replace(/(?:^|\s)(?:sang|qua)$/iu, "");
    return { ...out, ...(left && editFields({ ...req, text: left }, now)), days: on.byday.map((d) => addDaysTo(day0, (d - weekdayOfDay(day0) + 7) % 7)).sort() };
  }
  // "6:00 đến 6:30" is as said, like "6h": no part of the day, no guess at the evening
  const span = CLOCKS.exec(f);
  if (span) {
    const [h1, m1, h2, m2] = span.slice(1).map((x) => +(x || 0)), len = (h2 * 60 + m2 - h1 * 60 - m1 + 1440) % 1440;
    if (h1 < 24 && h2 <= 24 && m1 < 60 && m2 < 60 && len) return { ...out, time: h1 * 60 + m1, len };
  }
  const nudge = NUDGE.exec(f);
  if (nudge && f !== "lui") return { ...out, shift: { minutes: nudge.groups!.late ? 30 : -30 } };
  const ends = END_AT.exec(f);
  if (ends) {
    const tail = f.slice(ends[0].length).replace(new RegExp(`^${HOUR}`), "$&h");
    const { time, ...more } = editFields({ ...req, text: `lúc ${tail}` }, now);
    if (time === undefined) return out;
    const half = time > 0 && time <= 720 && !/^0|[ap]m(?![a-z])|(?<![a-z])(?:sang|trua|chieu|toi|dem|khuya)(?![a-z])/.test(tail);
    return { ...out, ...more, end: time || 1440, ...(half && { endHalf: true }) };
  }
  const endCue = END_PART.exec(folded.text);
  if (endCue) {
    const cut = folded.map[endCue.index];
    const [head, tail] = [text.slice(0, cut), text.slice(cut)].map((part) => editFields({ ...req, text: part.replace(/^[\s,;]+|[\s,;]+$/g, "") }, now));
    if (Object.keys(head).length && tail.end !== undefined) return { ...out, ...head, ...tail };
  }
  const amount = (re: RegExp, skip = 0) => { const m = re.exec(f); return m ? amountOf(m.slice(1 + skip)) : undefined; };
  const shift = (a: Amount, sign: number): EditFields => ({ ...out, shift: a.days ? { days: sign * a.days } : { minutes: sign * a.minutes } });
  // "đổi 90 phút" is a new length, "dời 90 phút" a move; "dời 3h", "đẩy lên 3h", "lùi xuống 4h" name a clock
  const toLength = /^đổi/iu.test(text), toClock = /^(?:doi|chuyen)(?: xuong)? \d|^(?:\w+ )?(?:len|xuong) \d/.test(f);
  const due = amount(EXTEND_DUE);
  if (due) return due.days ? { ...out, deadlineDays: due.days } : out;
  const later = toLength ? undefined : amount(LATER), earlier = amount(EARLIER), said = AFTER_AMOUNT.exec(f);
  if (earlier && !(earlier.clock && toClock)) return shift(earlier, -1);
  if (later && !(later.clock && toClock)) return shift(later, 1);
  if (said) { const a = amountOf(said.slice(1)); if (a) return shift(a, /^(?:som|earlier)$/.test(said[5]) ? -1 : 1); }
  // "sau 30p", "1h30 sau": later by that much; "sau 8h" is after a clock
  const behind = amount(BEHIND) ?? amount(BEHIND_END);
  if (behind && (!behind.clock || BEHIND_END.test(f))) return shift(behind, 1);
  const compare = compareOf(f);
  if (compare !== undefined) return { ...out, by: compare };
  const longer = amount(LONGER), shorter = amount(SHORTER), len = amount(LENGTH);
  if (longer || shorter) { const by = longer?.minutes ?? -shorter!.minutes; return by ? { ...out, by } : out; }
  // a bare "3h" or "đổi thành 8h" is a clock
  if (len?.minutes && !(len.clock && !/^(?:.* )?(?:con|chi|only|dai|trong|for) /.test(f))) return { ...out, len: len.minutes };

  const ref = req.ref ?? refOf(now), today = `${ref.y}-${String(ref.m).padStart(2, "0")}-${String(ref.d).padStart(2, "0")}`;
  // "đến hết tuần sau", "trong 2 tuần": any day up to then
  const end = DUE.test(f) ? undefined : repeatEnd(text, ref, true);
  if (end && !fold(text.slice(0, end.start) + text.slice(end.end)).text.trim() && (end.span || /(?<![a-z])(?:het|cuoi|end of)(?![a-z])/.test(f)))
    return { ...out, range: { from: today, to: end.until ?? spanEnd(today, end.span!) } };
  // "by Fri" is up to Friday, that day too
  const by = /^by\s+/i.exec(text);
  if (by) {
    const { range, ...more } = editFields({ ...req, text: text.slice(by[0].length) }, now);
    if (range) return { ...out, ...more, range: { from: today, to: range.to ?? range.from }, latest: true };
  }

  for (const [re, vi] of EN_EDIT) text = text.replace(re, vi);
  // "until dec 5", "đến 25/12": from today up to that day, not that day alone
  const upTo = /^(?:until|till|đến|den|tới|toi)\s+(.+)$/iu.exec(text), upEdit: EditFields = upTo ? editFields({ ...req, text: upTo[1] }, now) : {};
  if (upEdit.range && !upEdit.range.to) { const { range, ...more } = upEdit; return { ...out, ...more, range: { from: today, to: range!.from } }; }
  // the move words go, so "sang" is not read as "sáng" nor "tới 3h" as an end; "từ T2 sang T4" keeps where it goes
  text = text
    .replace(/^(?:tất cả|tat ca)\s+/iu, "")
    .replace(/^(?:dời|doi|chuyển|chuyen|đổi|hoãn|hoan|lùi|lui|đẩy|day|để|move|reschedule|push|postpone)(?!\p{L})\s*(?:(?:lịch|lich|giờ|gio|ngày|ngay|it|việc này|(?:(?:1|một|mot) )?(?:buổi|buoi)(?: (?:này|nay))?)(?!\p{L})\s*(?!\d))?/iu, "")
    .replace(/^từ\s+.+?\s+(?=(?:sang|qua)\s)/iu, "")
    .replace(/^(?:sang|qua|vào|vao|đến|den|tới|về|ve|thành|thanh|lại|lai|lên|xuống|to|on)\s+/iu, "")
    .replace(/^(hạn(?:\s+(?:chót|nộp))?|han(?:\s+(?:chot|nop))?|deadline|dl)\s+(?:sang|qua|thành|thanh|to)\s+/iu, "$1 ")
    // "đổi t4 thành t5": the day it moves to, not the one it was
    .replace(new RegExp(`^${DAY_WORD}\\s+(?:thành|thanh|sang|qua|to)\\s+(?=${DAY_WORD}$)`, "iu"), "");
  if (!text || /(?<![a-z])hom qua(?![a-z])/.test(fold(text).text)) return out;
  const source = req.source ?? "typed";
  const rest = fold(text).text, dated = findMentions(repair(text, source).text).some((m) => m.kind === "date");
  // with no day said the session keeps its own, and its clock is as said: read from early morning, so "8h" is not tonight because 8:00 has passed
  const item = read(`ôn bài ${/^\d{1,2}\s*(?:h|g|gio)\s*\d{0,2}$/.test(rest) ? "lúc " : ""}${text}`, { ref: dated ? ref : { ...ref, h: 5, mi: 0 }, source }).items[0];
  if (!item) return out;
  const isSaid = (k: string) => !item.inferred?.includes(k);
  // a deadline word with no day or clock read says nothing: the reader's default due day is not the student's
  if (DUE.test(rest) && !dated && !isSaid("deadline")) return out;
  if (item.durationMinutes && isSaid("durationMinutes")) out.len = item.durationMinutes;
  if (item.location) out.location = item.location;
  if (DUE.test(rest)) { if (item.deadline) out.deadline = item.deadline; return out; }
  if (item.windows?.length && isSaid("windows")) out.windows = windowsOf(item.windows);
  if (item.startsAt) {
    // "học lý 8h tối" names another task: a clock is a move only with filler beside it
    if (namesOther(item.title)) return {};
    const time = minutesOf(item.startsAt);
    if (dated) out.range = { from: item.startsAt.slice(0, 10) };
    // midnight ends the day it is said of
    if (isSaid("time")) out.time = !dated && time === 0 ? 1440 : time;
    return out;
  }
  const from = item.notBefore?.slice(0, 10), to = item.deadline?.slice(0, 10), start = item.notBefore ? minutesOf(item.notBefore) : 0;
  if (start) out.after = start;
  // "2 tiếng nữa": that clock, not a bound
  if (/(?:tieng|gio|phut|p|h) nua$/.test(rest) && item.deadline) return { ...out, range: { from: to! }, time: minutesOf(item.deadline) };
  const before = /(?<![a-z])truoc(?![a-z])/.test(rest);
  if (before && to && !isSaid("deadline")) {
    // "trước T6": up to the day before, the latest one that has room
    if (nextDay(to, -1) >= today) { out.range = { from: today, to: nextDay(to, -1) }; out.latest = true; }
    return out;
  }
  if (item.deadline && isSaid("deadline")) out.before = minutesOf(item.deadline);
  if (item.days?.length) out.days = item.days;
  else if (dated && (from ?? to)) out.range = { from: (from ?? to)!, ...(from && to && to > from ? { to } : {}) };
  if (item.clocks?.length) { out.after = minutesOf(`0000-00-00 ${item.clocks[0].from}`); out.before = minutesOf(`0000-00-00 ${item.clocks[0].to}`); }
  return out;
}

export const readerRoutes: Extension = (s) => {
  const r = (method: string, path: string, run: Route[2]): Route => [method, new RegExp(`^${path}$`), run];
  return [
    r("POST", "/nlu/read", async ({ body }) => readWith(s, requestOf(body))),
    r("POST", "/nlu/edit", async ({ body }) => editFields(requestOf(body))),
    // no model, no quota
  ];
};
