// Sizes the reader's items by their class (size.ts): the length, sittings, due and repeat the words did not say.
// A said length, clock, day or due always stays. Pure.
import type { ReaderItem, ReaderSource, ReaderWC, ReaderWindow } from "../shared";
import { frameOf } from "../frame";
import { sizeOf } from "../size";
import { affinityOf } from "./assemble";
import type { CalDay } from "./daypick";
import { fold } from "./fold";

const DAY = 86_400_000;
/** App time is fixed UTC+7 (see dlu/parse/time.ts). */
const VN = 7 * 3_600_000;
const p2 = (n: number) => String(n).padStart(2, "0");
const ymd = (ms: number) => new Date(ms + VN).toISOString().slice(0, 10);
/** Whole VN days since the epoch: a day is the same number at any hour. */
const dayNo = (ms: number) => Math.floor((ms + VN) / DAY);
/** A wall clock "YYYY-MM-DD HH:mm" in UTC+7, as epoch ms. */
const msOf = (s: string) => Date.parse(`${s.replace(" ", "T")}:00Z`) - VN;
const nowOf = (r: ReaderWC) => msOf(`${r.y}-${p2(r.m)}-${p2(r.d)} ${p2(r.h ?? 0)}:${p2(r.mi ?? 0)}`);

export interface SizeOpts {
  ref: ReaderWC;
  source: ReaderSource;
  calendar?: CalDay[];
  affinity?: Map<string, number>;
  /** Per frame class, the learned multiplier of its guesses (context.ts classMults). */
  classMult?: Record<string, number>;
}

/** Words an exam and a course title share no meaning in: "ôn thi giải tích" names "Giải tích". */
const STOP = new Set(["thi", "tap", "kiem", "tra", "hoc", "bai", "ngay", "mid", "final", "quiz", "giua", "cuoi", "tieng", "lap", "trinh", "kinh", "thuat"]);
const words = (s: string) => new Set(fold(s).text.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w)));

/** The day of the first synced exam whose course the title names, else undefined. */
function examDay(title: string, cal: CalDay[] | undefined): string | undefined {
  const mine = words(title);
  for (const d of cal ?? []) for (const e of d.exams) for (const w of words(e.title)) if (mine.has(w)) return d.date;
  return undefined;
}

const said = (it: ReaderItem) => it.durationMinutes !== undefined && !it.inferred.includes("durationMinutes");
const mark = (it: ReaderItem, key: string) => {
  if (!it.inferred.includes(key)) it.inferred.push(key);
};

/** Words that make a due a deadline cue ("trước 15/11", "hạn 10h"): one task, not a span's end. */
const DEADLINE_CUE = /\b(?:truoc|han|cham nhat|deadline|trc)\b/;
/** Words that name the end of a range: "tới ngày 20/11", "đến 31/12", "hết tháng này", "trong năm nay". */
// "tuần tới", "tháng tới" mean next, not until
const RANGE_END = /(?<!\p{L})(?:(?<!(?:tuần|tháng|năm|tuan|thang|nam)\s)tới|đến|hết|trong)(?!\p{L})/iu;

/**
 * A practice repeats over a span: a range end ("tới ngày 20/11", "đến 31/12", "trong tháng này") or a span the line carried
 * ("tuần sau", "trong năm nay"), or with no due at all. A day the words name is one task: a clock, a weekday or day, a
 * due today or tomorrow, a day's start and due on one day, or a deadline cue ("trước 15/11", "hạn …").
 */
const namesDay = (it: ReaderItem, now: number) => {
  if (it.startsAt || it.days?.length || it.clocks?.length) return true;
  if (!it.deadline) return false;
  const start = dayNo(msOf(it.notBefore ?? `${ymd(now)} 00:00`));
  const due = dayNo(msOf(it.deadline));
  if (due - dayNo(now) <= 1 || DEADLINE_CUE.test(fold(it.evidence).text)) return true;
  // "tới" and "tối" fold alike: the accented word tells the end of a range from an evening
  if (RANGE_END.test(it.evidence.normalize("NFC")) && !/(?<!\p{L})trong tuần(?!\p{L})/iu.test(it.evidence)) return false;
  // a short span ("tuần sau") is one flexible task in it; a long one ("tháng sau", "năm nay") is a habit through it
  return due - start < 13;
};

/** Words that make a dateless or spanned practice a repeat: a rate, "mỗi ngày", "hàng ngày", a daily routine. Folded, so "moi" needs its unit: "mới" folds alike. */
const REPEAT_SAID = /(?<![a-z])(?:moi (?:\d+ )?(?:ngay|sang|trua|chieu|toi|dem|buoi|hom|gio|tuan|thang|thu|t[2-7]|cn|chu nhat|cuoi tuan)|hang (?:ngay|sang|toi|tuan|thang)|(?:mot|1) (?:ngay|tuan|thang)(?! (?:nay|toi|sau|truoc|nua))|truoc khi ngu|sau khi (?:thuc|ngu) day|daily|weekly|every)(?![a-z])|\/ ?(?:ngay|tuan|thang)(?![a-z])/;

/** "code b-tree và lsm": one item per object, each "Code …" with the verb as typed. Undefined when the title does not start with its verb. */
function objectItems(it: ReaderItem, o: SizeOpts): ReaderItem[] | undefined {
  const f = frameOf(it.title);
  if (!f.cls || !f.verb || f.objects.length < 2 || said(it) || it.rrule || it.windows?.length || it.clocks?.length || it.days?.length) return undefined;
  if (sizeOf(f, { now: nowOf(o.ref) }).shape !== "project") return undefined;
  const parts = it.title.split(/\s*(?:,|&|\+)\s*|\s+(?:và|va)\s+/i).map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2 || !fold(parts[0]).text.startsWith(f.verb)) return undefined;
  const vf: string = f.verb;
  const verb = parts[0].split(/\s+/).slice(0, vf.split(" ").length).join(" ");
  const cap = (s: string) => s[0].toLocaleUpperCase("vi") + s.slice(1);
  return parts.map((p, i) => ({
    ...it,
    title: cap(i === 0 || fold(p).text.startsWith(vf) ? p : `${verb} ${p}`),
    inferred: [...it.inferred],
    flags: [...it.flags],
    alternatives: [...it.alternatives],
  }));
}

/** Sizes one flexible item by its class. Returns it (changed in place). */
function sizeOne(it: ReaderItem, o: SizeOpts): ReaderItem {
  const f = frameOf(it.title, it.note);
  // an exam's prep keeps the workload length the reader gave it
  if (!f.cls || it.prep) return it;
  it.cls = f.cls;
  const now = nowOf(o.ref);
  // a later start is the day the length and due count from: "ôn bài sau 20/11" is due after 20/11
  const from = it.notBefore ? Math.max(now, msOf(it.notBefore)) : now;
  const exam = f.cls === "exam_review" && !it.deadline ? examDay(it.title, o.calendar) : undefined;
  const ctx = {
    now: from,
    prep: affinityOf(o.affinity, it.title),
    spanEnd: it.deadline ? msOf(it.deadline) : undefined,
    anchorDue: exam ? msOf(`${exam} 00:00`) - 60_000 : undefined,
  };
  const mult = o.classMult?.[f.cls];
  const size = sizeOf(f, { ...ctx, classMult: mult });
  // the length before the learned multiplier: what a done task is measured against
  const plain = mult === undefined ? size.total : sizeOf(f, ctx).total;
  if (size.shape === "practice") {
    // a repeat is said by the words or by a span to fill; a count is exactly that many sessions (sittings)
    const count = countOf(it);
    if (!it.rrule && !namesDay(it, now) && (REPEAT_SAID.test(fold(it.evidence).text) || (!count && it.deadline))) {
      it.rrule = size.rrule;
      mark(it, "rrule");
      // a repeat's span end is its UNTIL, never a day-end deadline of its own
      if (it.deadline) it.inferred = it.inferred.filter((k) => k !== "deadline");
      it.deadline = undefined;
      if (!it.notBefore) {
        it.notBefore = `${ymd(now)} 00:00`;
        mark(it, "notBefore");
      }
    }
    // a session's length: the rule's sitting, not its whole span
    if (!said(it)) {
      it.durationMinutes = size.perSitting;
      mark(it, "durationMinutes");
      it.sized = true;
      it.guessMin = undefined; // a session's length is per sitting: not measured per class
    }
    return it;
  }
  if (!said(it)) {
    it.durationMinutes = size.total;
    mark(it, "durationMinutes");
    it.sized = true;
    it.guessMin = plain;
    // a project's sittings: a said length is one sitting and never split
    if (size.shape === "project") it.sittingMinutes = size.perSitting;
  }
  // a meeting or appointment has a length only: its due is not a thing it has
  if (size.shape === "event") return it;
  if (!it.deadline && size.due !== undefined) {
    it.deadline = `${ymd(size.due)} 23:59`;
    mark(it, "deadline");
    if (exam) it.anchor = { kind: "exam", at: exam };
    else it.defaultDue = true;
  }
  return it;
}

const SPOKEN_N: Record<string, number> = { hai: 2, ba: 3, bon: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, muoi: 10 };
/** "ôn thi 5 buổi": a count of sittings, never a rate ("3 buổi một tuần"), a label ("bài 3 buổi tối") or a part ("2 buổi sáng", which repair.ts turns round) unless weekdays follow. Folded. */
const SIT_COUNT = /(?<![\d/.:a-z])(?<!(?<![a-z])(?<!(?:hoc|on|lam|tap|doc) )(?:bai|chuong|phan|cau|muc|de) )(\d{1,2}|hai|ba|bon|nam|sau|bay|tam|chin|muoi) buoi(?![a-z])(?!\s*(?:\/|mot|moi|1)?\s*tuan(?! (?:nay|toi|sau|truoc|nua)))(?! (?:sang|trua|chieu|toi|dem)(?![a-z])(?! (?:thu \d|t[2-7]|cn|chu nhat)(?![a-z\d])))/;

const PART_WINDOW: Record<string, ReaderWindow> = { sang: "MORNING", trua: "NOON", chieu: "AFTERNOON", toi: "NIGHT" };
const countOf = (it: ReaderItem) => {
  const f = fold(it.evidence).text;
  const m = SIT_COUNT.exec(f);
  if (!m) return 0;
  // "học guitar 4 buổi": the count left at the end of the title; the 3 of "bài 3 3 buổi" is the title's own
  const last = f.slice(0, m.index).trim().split(/\s+/).at(-1);
  if (last && fold(it.title).text.toLowerCase().endsWith(`${last} ${m[1]}`)) it.title = it.title.slice(0, -m[1].length).trimEnd();
  return SPOKEN_N[m[1]] ?? +m[1];
};

/** One counted session of a guessed length: the class's own, an hour of a chore, else 90 minutes as all deep work (size.ts). */
export const sittingOf = (it: Pick<ReaderItem, "sittingMinutes" | "sized" | "guessMin" | "durationMinutes">): number =>
  // sized with no guessMin: a practice, its length is one session's
  it.sittingMinutes ?? (it.sized ? (it.guessMin ? 60 : it.durationMinutes!) : 90);

/** "3 buổi/tuần", "3 buổi tuần sau": the sessions of a repeat. Folded. */
const RATE = /(?<![\d/.:a-z])(?:\d{1,2}|hai|ba|bon|nam|sau|bay|tam|chin|muoi) buoi(?![a-z])/;

/**
 * "ôn thi 5 buổi trước 25/11": one task in that many sittings, each the said length ("mỗi buổi 2 tiếng" reads as one
 * sitting's length) or `sittingOf` its class. A repeat's session, or a day's of "mỗi ngày", is one sitting, never the whole project again.
 */
function sittings(it: ReaderItem, days: ReaderItem[]): ReaderItem {
  const n = it.rrule ? 0 : countOf(it);
  const counted = it.rrule ? RATE.test(fold(it.evidence).text) : n === 1;
  const daily = /FREQ=DAILY/.test(it.rrule ?? "") || it.planKey?.startsWith("recur");
  if (!said(it) && (counted || (it.sittingMinutes && daily))) {
    it.durationMinutes = counted ? sittingOf(it) : Math.min(it.durationMinutes!, it.sittingMinutes!);
    delete it.sittingMinutes;
    it.guessMin = undefined;
  }
  if (it.rrule) return it;
  // "3 buổi tối trước t2": the part is the sessions', never the hour they are due
  const f = fold(it.evidence).text;
  const part = /(?<![a-z])buoi (sang|trua|chieu|toi) \d{1,2} buoi(?![a-z])/.exec(f)?.[1];
  if (part && it.deadline && !it.windows && !/\d ?(?:h|g|gio|:\d\d)(?![a-z])/.test(f)) {
    it.windows = [PART_WINDOW[part]];
    it.deadline = `${it.deadline.slice(0, 10)} 23:59`;
  }
  if (n < 2 || n > 30) return it;
  // "tổng cộng 6 tiếng": a said total is shared out
  const total = /(?<![a-z])tong(?: cong)?(?![a-z])/.test(fold(it.evidence).text);
  const per = said(it) ? (total ? Math.max(15, Math.round(it.durationMinutes! / n / 15) * 15) : it.durationMinutes!) : sittingOf(it);
  // "2 buổi t3 t5": the count is all the days', the first ones taking what is over
  const mine = Math.max(1, Math.floor(n / days.length) + (days.indexOf(it) < n % days.length ? 1 : 0));
  if (mine > 1) it.sittingMinutes = per;
  else delete it.sittingMinutes;
  it.durationMinutes = mine * per;
  // the count is said: the total stands, never shrunk to one free gap as a guess would be (policy.ts fitGap)
  it.inferred = it.inferred.filter((k) => k !== "durationMinutes");
  it.guessMin = undefined;
  return it;
}

/**
 * Sizes the flexible items of a typed or spoken read. A project with several objects becomes one item per object,
 * unless an item is linked in an order chain (its links hold the item itself) or has a said length.
 */
export function sizeItems(items: ReaderItem[], o: SizeOpts, linked: Set<ReaderItem>): ReaderItem[] {
  if (o.source !== "typed" && o.source !== "voice") return items;
  // the rows one clause made, a day or part each
  const rows = new Map(items.map((it) => [it, items.filter((x) => x === it || (!!it.planKey && x.planKey === it.planKey && x.title === it.title))]));
  return items.flatMap((it) => {
    if ((it.type !== "PLAN" && it.type !== "ASSIGNMENT") || it.startsAt || it.prep) return [it];
    const split = linked.has(it) ? undefined : objectItems(it, o);
    return (split ?? [it]).map((x) => sittings(sizeOne(x, o), split ? [x] : rows.get(it)!));
  });
}
