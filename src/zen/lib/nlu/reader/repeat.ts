// What a line says about a repeat: where it ends, the weekdays it is on and the days it skips. The capture reader and the
// edit sheet both read it here. Matches run on folded text; offsets are into the raw text. "tới" and "tối" fold alike, so the raw word decides.
import type { ReaderWC } from "../shared";
import { fold } from "./fold";
import { holidayOf } from "./holidays";
import { SPREAD } from "./rules";

const DAY = 86_400_000;
const dayStr = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const weekdayOfDay = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
export const addDaysTo = (day: string, n: number) => dayStr(Date.parse(day) + n * DAY);
const today = (r: ReaderWC) => dayStr(Date.UTC(r.y, r.m - 1, r.d));
const addMonths = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return dayStr(Date.UTC(y, m - 1 + n, Math.min(d, new Date(Date.UTC(y, m + n, 0)).getUTCDate())));
};

const NUMS = ["", "mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"];
const EN_NUMS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const NUM = `\\d{1,3}|${NUMS.slice(1).join("|")}|${EN_NUMS.slice(1).join("|")}|an?|nua`;
export const numOf = (w: string) => (/^\d/.test(w) ? +w : /^an?$/.test(w) ? 1 : w === "nua" ? 0.5 : Math.max(NUMS.indexOf(w), EN_NUMS.indexOf(w)));

const EN_DAY = ["sun(?:days?)?", "mon(?:days?)?", "tue(?:s|sdays?)?", "wed(?:nesdays?|s)?", "thu(?:rs?|rsdays?)?", "fri(?:days?)?", "sat(?:urdays?)?"];
/** "thu 6" is thứ 6, so English "Thu" is a day only away from a digit. */
const WD = `(?:thu ?[2-7]|t[2-7]|chu nhat|cn|(?:${EN_DAY.join("|")})(?! ?\\d))`;
const L = "(?<![a-z\\d/])", R = "(?![a-z\\d/])";
/** JavaScript weekday of one `WD` word. */
function wdOf(w: string): number {
  const n = /^(?:thu ?|t)([2-7])$/.exec(w);
  return n ? +n[1] - 1 : /^(?:cn|chu nhat)$/.test(w) ? 0 : EN_DAY.findIndex((d) => new RegExp(`^${d}$`).test(w));
}

const WEEK = "(?:sau nua|nay|sau|toi)";
/** English months, folded, in order. "may" is not read in WHEN: "máy 5" is a machine. */
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTHS = "(?:january|february|march|april|june|july|august|september|sept|sep|october|november|december|jan|feb|mar|apr|jun|jul|aug|oct|nov|dec)";
/** A day or a stretch of days, as groups the function below reads. */
const WHEN = [
  `(?<w>(?:(?:het|cuoi|dau|giua|trong|ca) )?tuan ${WEEK}|(?:het|cuoi) tuan)`,
  "(?<mo>(?:(?:het|cuoi|trong|ca) )?thang (?:nay|sau|toi|\\d{1,2})|(?:het|cuoi) thang)",
  "(?<ye>(?:(?:het|cuoi) )?nam (?:nay|sau)|(?:het|cuoi) nam)",
  "(?<en>(?:(?:the )?end of )?(?:the )?(?:next|this) (?:week|month|year)|(?:the )?end of (?:the )?(?:week|month|year))",
  "(?:ngay )?(?<dm>\\d{1,2}[/.-]\\d{1,2}(?:[/.-]\\d{4})?)",
  "ngay (?<nd>\\d{1,2}(?: thang \\d{1,2})?)",
  `(?<mon>${MONTHS} \\d{1,2}|\\d{1,2} ${MONTHS})`,
  `(?<wd>(?:next )?${WD}(?: tuan ${WEEK}| next week)?)`,
  "(?<rel>ngay mai|mai|ngay kia|tomorrow)",
  "(?<tod>hom nay|toi nay|today|tonight)",
].join("|");

const iso = (w: ReaderWC) => dayStr(Date.UTC(w.y, w.m - 1, w.d));

/** Day `d` of month `m` (the reference month when none), in the year it falls on or after `ref`. `31/2` is no day. */
function dayIn(d: number, m: number | undefined, y: number | undefined, ref: ReaderWC): [string, string] | undefined {
  const now = today(ref);
  const at = (yy: number, mm: number) => dayStr(Date.UTC(yy, mm - 1, d));
  let day = at(y || ref.y, m || ref.m);
  if (day < now && !y) day = m ? at(ref.y + 1, m) : at(ref.y, ref.m + 1);
  return +day.slice(8) === d && (!m || +day.slice(5, 7) === m) ? [day, day] : undefined;
}

/** The first and last day of a `WHEN` match. */
function daysOf(g: Record<string, string | undefined>, ref: ReaderWC): [string, string] | undefined {
  const now = today(ref);
  const monday = addDaysTo(now, -((weekdayOfDay(now) + 6) % 7));
  const weeks = (w: string) => (/sau nua/.test(w) ? 2 : /(?:sau|toi)$|next/.test(w) ? 1 : 0);
  if (g.w || (g.en && /week/.test(g.en))) {
    const from = addDaysTo(monday, 7 * weeks(g.w ?? g.en!));
    return [from, addDaysTo(from, 6)];
  }
  if (g.mo || g.en?.includes("month")) {
    const w = g.mo ?? g.en!, n = /thang (\d+)/.exec(w);
    if (n && (+n[1] < 1 || +n[1] > 12)) return undefined;
    const y = n && +n[1] < ref.m ? ref.y + 1 : ref.y, m = n ? +n[1] : ref.m + weeks(w);
    return [dayStr(Date.UTC(y, m - 1, 1)), dayStr(Date.UTC(y, m, 0))];
  }
  if (g.ye || g.en) {
    const y = ref.y + weeks(g.ye ?? g.en!);
    return [`${y}-01-01`, `${y}-12-31`];
  }
  if (g.dm || g.nd) {
    const [d, m, y] = (g.dm ?? g.nd!).split(/\D+/).filter(Boolean).map(Number);
    return dayIn(d, m, y, ref);
  }
  if (g.mon) return dayIn(+/\d+/.exec(g.mon)![0], MON.findIndex((x) => g.mon!.replace(/\d+/g, "").trim().startsWith(x)) + 1, undefined, ref);
  // "nghỉ tết": mùng 1 to mùng 5, one run of days
  if (g.tet) {
    const first = holidayOf("mung 1 tet", ref), last = holidayOf("mung 5 tet", ref);
    return first && last ? [iso(first), iso(last)] : undefined;
  }
  if (g.tod) return [now, now];
  if (g.rel) {
    const day = addDaysTo(now, g.rel === "ngay kia" ? 2 : 1);
    return [day, day];
  }
  if (g.wd) {
    const [, next, name, tail] = /^(next )?(.*?)(?: (tuan .*|next week))?$/.exec(g.wd)!;
    const wd = wdOf(name);
    const off = (wd + 6) % 7;
    const day = next || tail ? addDaysTo(monday, off + 7 * (next ? 1 : weeks(tail))) : addDaysTo(now, (wd - weekdayOfDay(now) + 7) % 7);
    return [day, day];
  }
  return undefined;
}

export interface RepeatEnd {
  /** Raw offsets of the words, with the comma before them. */
  start: number;
  end: number;
  /** The last day. */
  until?: string;
  /** A length: counted from the first sitting, from today ("2 tuần tới") or on from the last sitting ("thêm 2 tuần"). */
  span?: { n: number; unit: "day" | "week" | "month"; from: "start" | "now" | "last" };
}

const LEAD = "(?:(?:va|and|chi|only|just|nhung|lap(?: lai)?|repeat(?:s|ing)?|keo dai|gia han|extend|dien ra)\\s+)*";
const TAIL = "(?:\\s+(?:thoi|only|thoi nhe|nhe|la dung))*";
const UNTIL = new RegExp(`${L}${LEAD}(?:(?<cue>(?:cho )?(?:den|toi)|ket thuc(?: vao| o)?|(?:ngung|dung)(?: lai)?(?: vao| sau| o)?|until|till?|through|thru|(?:stops?|ends?)(?: on| at| by| after)?)\\s+|(?=het ))(?:${WHEN})${R}${TAIL}`, "g");
const SPAN = new RegExp(
  `${L}${LEAD}(?<pre>(?:(?:them|trong|vong|khoang|for|within|over|the|next)\\s+)*)(?<n>${NUM})\\s*(?:more\\s+)?(?<u>ngay|tuan|thang|days?|weeks?|months?)(?<suf>(?:\\s+(?:toi|tiep theo|sap toi|ke tiep|tiep|nua|lien tiep|lien tuc|more|dau tien|dau))*)${R}${TAIL}`,
  "g",
);
/** Before "đến": a move ("dời đến thứ 6") or the first half of a range ("t3 đến t7"). */
const MOVE = /(?<![a-z])(?:doi|chuyen|(?<!every |each |per |a )day|lui|hoan|move|push|postpone|reschedule|sang|qua|bat dau|start)(?: (?:lich|ngay|buoi nay|no|it|lai|len|back|to))?\s*$/;
/** "sáng" (morning) folds to "sang", a move word. */
const moved = (raw: string, f: { text: string; map: number[] }, at: number) => MOVE.test(f.text.slice(0, at)) && !/sáng\s*$/i.test(raw.slice(0, f.map[at]).normalize("NFC"));
const HALF = new RegExp(`(?:${WD}|\\d{1,2}/\\d{1,2}(?:/\\d{4})?|(?<![a-z])(?:mai|nay|tuan sau))\\s*$`);

/** Where the line says its repeat ends. `bare` also takes a length with no cue ("2 tuần"), as an edit of a series says it. `placed`: the series has sittings, so "nữa" and "more" extend it from its last one. */
export function repeatEnd(raw: string, ref: ReaderWC, bare = false, placed = false): RepeatEnd | undefined {
  const f = fold(raw);
  const at = (m: RegExpExecArray) => {
    let s = m.index;
    while (s && /[\s,;]/.test(f.text[s - 1])) s--;
    const e = m.index + m[0].length;
    return { start: s ? f.map[s] : 0, end: e < f.map.length ? f.map[e] : raw.length };
  };
  const rawOf = (m: RegExpExecArray) => raw.slice(f.map[m.index], f.map[m.index + m[0].length] ?? raw.length).normalize("NFC").toLowerCase();
  for (const m of f.text.matchAll(UNTIL)) {
    const g = m.groups!, said = rawOf(m), before = f.text.slice(0, m.index);
    // "tối thứ 6" is an evening, "đúng thứ 6" is exactly Friday
    if ((/^(?:cho )?toi$/.test(g.cue ?? "") && !/tới/.test(said)) || (/^dung/.test(g.cue ?? "") && /đúng|dùng/.test(said))) continue;
    if (moved(raw, f, m.index) || ((g.wd || g.dm || g.nd) && HALF.test(before))) continue;
    // "từ 3/1 đến 20/1", "từ thứ 2 đến hết tuần sau" are ranges
    if (/(?<![a-z])(?:tu|from|between)\s+[^,;]*$/.test(before) && HALF.test(before)) continue;
    const days = daysOf(g, ref);
    if (days) return { ...at(m), until: days[1] };
  }
  for (const m of f.text.matchAll(SPAN)) {
    const g = m.groups!, before = f.text.slice(0, m.index), after = f.text.slice(m.index + m[0].length);
    const pre = g.pre.trim(), suf = g.suf.trim(), lead = f.text.slice(m.index).startsWith(g.n) ? "" : "x";
    // "mỗi 2 tuần", "3 buổi trong 4 tuần", "1 tuần 3 buổi", "sau 2 tuần", "2 tuần nữa" and "2 tuần sau" say something else
    if (/(?:moi|every|buoi|lan|sessions?|times|\/|sau|truoc|in|after|before|cach|han|per)\s*$/.test(before) || (!lead && /(?:thu|ngay|[\d:.]|\dh)\s*$/.test(before)) || moved(raw, f, m.index)) continue;
    if (/^\s*(?:\/|(?:mot|1|\d+)\s+(?:lan|buoi)|sau(?![a-z])|truoc(?![a-z])|\d)/.test(after)) continue;
    // "sau tuần tới" is after next week, not six weeks
    if (g.n === "sau" && !/sáu/.test(rawOf(m))) continue;
    const more = /\b(?:nua|more)\b/.test(m[0]);
    if (!lead && !suf && !more && !(bare && !/^(?:ngay|day)/.test(g.u))) continue;
    if (!lead && more && !placed) continue;
    let n = numOf(g.n), unit: "day" | "week" | "month" = /^(?:ngay|day)/.test(g.u) ? "day" : /^(?:tuan|week)/.test(g.u) ? "week" : "month";
    if (n === 0.5 && unit === "month") [n, unit] = [15, "day"];
    if (!Number.isInteger(n) || n < 1) continue;
    // "kéo dài 2 ngày" on sittings that exist adds to them; "kéo dài trong 2 tuần" is the whole length
    const from = /them/.test(pre) || /gia han|extend/.test(m[0]) || (placed && !/trong|for/.test(pre) && /keo dai/.test(m[0])) || suf === "more" || (more && placed) ? "last" : /toi|tiep|nua/.test(suf) || /next/.test(pre) ? "now" : "start";
    return { ...at(m), span: { n, unit, from } };
  }
  return undefined;
}

const START = new RegExp(`${L}(?<cue>(?:bat dau|start(?:s|ing)?|begin(?:s|ning)?)(?: lai)?(?: tu| vao| from| on)?|(?:ke )?tu|from)\\s+(?:${WHEN})${R}(?: (?:tro di|ve sau|on|onwards?))?(?!\\s*(?:den|toi|-|to|until)(?![a-z]))`);

/** The day a line starts at. `begin`: it says the repeat begins there ("bắt đầu từ thứ 2"); a plain "từ tuần sau" may only say from when a change holds. */
export function repeatStart(raw: string, ref: ReaderWC): { start: number; end: number; day: string; begin: boolean } | undefined {
  const f = fold(raw), m = START.exec(f.text), days = m && daysOf(m.groups!, ref);
  if (!m || !days) return undefined;
  const e = m.index + m[0].length;
  return { start: f.map[m.index], end: e < f.map.length ? f.map[e] : raw.length, day: days[0], begin: /^(?:bat|start|begin)/.test(m.groups!.cue!) };
}

/** The last day of a length that starts on `from`: "2 tuần" from a Monday ends on a Sunday. */
export function spanEnd(from: string, span: Pick<NonNullable<RepeatEnd["span"]>, "n" | "unit">): string {
  return addDaysTo(span.unit === "month" ? addMonths(from, span.n) : addDaysTo(from, span.n * (span.unit === "week" ? 7 : 1)), -1);
}

const CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
export const codesOf = (days: number[]) => [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d)).map((d) => CODES[d]);
export const daysOfCodes = (codes: string[]) => codes.map((c) => CODES.indexOf(c)).filter((d) => d >= 0);

/** `rule` with only this end. */
export const boundRule = (rule: string, end: { until: string } | { count: number }) =>
  [...rule.split(";").filter((p) => !/^(?:UNTIL|COUNT)=/.test(p)), "until" in end ? `UNTIL=${end.until.replace(/-/g, "")}T235959` : `COUNT=${end.count}`].join(";");

/** `rule` ended where the words say; a length in weeks is a count, so it runs from the first sitting whatever day that is. */
export function endRule(rule: string, end: Pick<RepeatEnd, "until" | "span">, first: string): string {
  if (end.until) return boundRule(rule, { until: end.until });
  const { n, unit } = end.span!;
  const step = +(/INTERVAL=(\d+)/.exec(rule)?.[1] ?? 1), byday = /BYDAY=([A-Z,]+)/.exec(rule)?.[1].split(",").length;
  if (unit === "week" && /FREQ=(?:DAILY|WEEKLY)/.test(rule)) {
    const daily = rule.includes("FREQ=DAILY");
    return boundRule(rule, { count: daily && !byday ? Math.ceil((7 * n) / step) : (byday ?? 1) * Math.ceil(n / step) });
  }
  return boundRule(rule, { until: spanEnd(first, end.span!) });
}

export interface RepeatDays {
  start: number;
  end: number;
  /** The weekdays the repeat is on from here, JavaScript numbers. */
  byday?: number[];
  /** Weekdays joining or leaving the ones it has. */
  add?: number[];
  drop?: number[];
  /** Local days with no sitting: "nghỉ 25/12", "bỏ tuần sau". */
  skip?: string[];
  /** How often: "hàng tuần" is every 1 week, "cách ngày" every 2 days. */
  every?: { n: number; unit: "day" | "week" };
  /** "2 tuần 1 lần": once in some weeks, on the weekday of the own sitting only. */
  own?: boolean;
}

const JOIN = "\\s*(?:,|va|voi|and|&|\\s)\\s*";
/** "t2 t4 t6", "thứ 2, 4 và 6", "Mon and Wed". A digit that is a clock ("7pm", "20h") is no sitting count. */
const DIGIT = "[2-7](?![\\d:h/]| ?(?:buoi|lan|sessions?|times|gio|tieng|phut|p|ngay|tuan|thang|hours?|min|am|pm)(?![a-z]))";
/** "t3-t5", "thứ 3 đến thứ 5": every day of it. */
const DAY_SPAN = `${WD} ?(?:-|den|to) ?${WD}`;
const LIST = `(?:${DAY_SPAN}|${WD})(?:${JOIN}(?:${DAY_SPAN}|${WD}|${DIGIT}))*`;
// A list ends where no more of it follows, so a shorter list never stands in for it; a date or a count after it is no clock.
const NOT_WEEK = `(?!\\s*(?:tuan ${WEEK}|next week|hoac|or|den|toi|-|to |\\d+\\/|(?!\\d{1,2}(?:h|:|\\s?(?:am|pm)(?![a-z])))\\d))(?!${JOIN}(?:${DAY_SPAN}|${WD}|${DIGIT}))`;
const ONLY = "(?:chi(?: vao| con)?|moi|hang|only(?: on)?|every|each|just|lap(?: lai)?(?: vao)?|repeat(?: on)?|doi (?:thanh|sang))";
const DROP = "(?:tru|bo|nghi|khong(?: lap| co)?|except|skip|no|without|minus|off)";
const ALL = new RegExp(`${L}(?:(?:lap(?: lai)?|repeat|doi (?:thanh|sang)) )?(?:(?:moi|hang) ngay|every ?day|daily|ca tuan(?!\\s+(?:sau|nay|toi|nua)))${R}`);
const NUMW = "\\d{1,2}|mot|hai|ba|bon|nam|bay|tam|chin|muoi|one|two|three|four|five|six|seven|eight|nine|ten";
const UNIT = (w: string): "day" | "week" => (/^(?:tuan|week)/.test(w) ? "week" : "day");
/** "1 tuần 2 buổi": a weekly count, spread over the week as "2 buổi/tuần" is. */
const PER_WEEK = new RegExp(`${L}(?:1|mot|one) (?:tuan|week) (${NUMW}) (?:buoi|lan|sessions?|times)${R}`);
/** "2 tuần 1 lần", "2 ngày 1 lần"; "cách tuần", "cách ngày", "every other week"; "hàng tuần", "weekly"; a part of the day ("mỗi tối", where only "mỗi" is cut). */
const EVERY_N = new RegExp(`${L}(${NUMW}) (tuan|ngay|week|day)s? (?:mot|1|one) (?:lan|time)s?${R}`);
const EVERY_GAP = new RegExp(`${L}(?:cach (tuan|ngay)|every other (week|day))${R}`);
const EVERY_ONE = new RegExp(`${L}(?:lap(?: lai)? |repeat )?(?:(?:hang|moi) tuan|weekly|every week)${R}`);
const PARTS = "toi|sang|trua|chieu|dem|khuya|night|morning|evening|afternoon";
const EVERY_PART = new RegExp(`${L}(?:lap(?: lai)? |repeat )?(?:moi|hang|every|each)(?= (?:${PARTS})${R})`);
const WORKDAYS = new RegExp(`${L}(?:${ONLY} )?(?:(?:cac )?ngay thuong|ngay trong tuan|weekdays?|thu 2 (?:den|toi) (?:thu )?6|t2 ?(?:-|den|toi) ?t6|mon(?:day)? ?(?:-|to) ?fri(?:day)?)${R}`);
const WEEKENDS = new RegExp(`${L}${ONLY} (?:cuoi tuan|weekends?)${R}`);
const A_WEEK = new RegExp(`${L}(?:${ONLY} )?(${NUM}) (?:buoi|lan|sessions?|times) ?(?:\\/|mot|1|moi|a|per|every)? ?(?:tuan|week)${R}(?! (?:nay|sau|toi))`);
const DROP_DATE = new RegExp(`${L}${DROP}\\s+(?:(?:buoi|ngay|hom|on)\\s+)?(?:${WHEN}|(?<tet>tet))${R}(?!\\s*(?:va|,|and)\\s*(?:${WD}))`);
/** "đổi t4 sang t5", "dời thứ 4 sang thứ 5", "move wed to thu": one weekday of the series moves to another. "t4 này" is one sitting. */
const MOVE_DAY = new RegExp(`${L}(?:doi|chuyen|move|lui)(?: (?:lich|buoi))?\\s+(${WD})(?!\\s*(?:nay|tuan))\\s+(?:sang|thanh|to|qua)\\s+(${WD})${R}`);
/** The weekdays a line moves from and to, as JavaScript numbers, with its raw offsets. */
export function moveDayOf(raw: string): { start: number; end: number; from: number; to: number } | undefined {
  const f = fold(raw), m = MOVE_DAY.exec(f.text);
  if (!m) return undefined;
  const e = m.index + m[0].length;
  return { start: f.map[m.index], end: e < f.map.length ? f.map[e] : raw.length, from: wdOf(m[1]), to: wdOf(m[2]) };
}
const DROP_DAYS = new RegExp(`${L}${DROP}\\s+(?:(?:cac|cac ngay|cuoi tuan va)\\s+)?(cuoi tuan|weekends?|${LIST})${NOT_WEEK}${R}`);
const ADD_DAYS = new RegExp(`${L}(?:them|add|plus)\\s+(?:ca\\s+)?(cuoi tuan|weekends?|${LIST})${NOT_WEEK}${R}`);
const ONLY_DAYS = new RegExp(`${L}${ONLY}\\s+(${LIST})${NOT_WEEK}${R}`);
const TWO_DAYS = new RegExp(`${L}(?<!(?:doi|chuyen|move) (?:tu )?)(${DAY_SPAN}(?:${JOIN}(?:${DAY_SPAN}|${WD}|${DIGIT}))*|${WD}(?:${JOIN}(?:${DAY_SPAN}|${WD}|${DIGIT}))+)${NOT_WEEK}${R}`);

function listDays(list: string): number[] {
  if (/^(?:cuoi|weekend)/.test(list)) return [6, 0];
  const days = [...list.matchAll(new RegExp(`(?<![a-z\\d/])(?:(${WD}) ?(?:-|den|to) ?(${WD})|${WD}|[2-7])${R}`, "g"))].flatMap((m) => {
    if (!m[1]) return [/^\d$/.test(m[0]) ? +m[0] - 1 : wdOf(m[0])];
    const from = wdOf(m[1]);
    return Array.from({ length: ((wdOf(m[2]) - from + 7) % 7) + 1 }, (_, i) => (from + i) % 7);
  });
  return [...new Set(days)];
}

/** The weekdays an edit line puts a repeat on, or the days it leaves out. "T4 hoặc T5" and "T3 đến T7 tuần sau" place one sitting, so they are neither. */
export function repeatDaysOf(raw: string, ref: ReaderWC): RepeatDays | undefined {
  const f = fold(raw);
  const at = (m: RegExpExecArray) => {
    const e = m.index + m[0].length;
    return { start: f.map[m.index], end: e < f.map.length ? f.map[e] : raw.length };
  };
  const range = /(?<![a-z])(?:hoac|or|between)(?![a-z])/.test(f.text);
  let m = DROP_DAYS.exec(f.text);
  // "nghỉ thứ 6" is every Friday; "nghỉ thứ 6 này" and "nghỉ 25/12" are one
  if (m && !/^\s*(?:nay|tuan|this)(?![a-z])/.test(f.text.slice(m.index + m[0].length))) return { ...at(m), drop: listDays(m[1]) };
  if ((m = DROP_DATE.exec(f.text))) {
    const days = daysOf(m.groups!, ref);
    if (days) return { ...at(m), skip: Array.from({ length: (Date.parse(days[1]) - Date.parse(days[0])) / DAY + 1 }, (_, i) => addDaysTo(days[0], i)) };
  }
  if ((m = PER_WEEK.exec(f.text)) && numOf(m[1]) >= 2) return { ...at(m), byday: daysOfCodes(SPREAD[Math.min(7, numOf(m[1]))].split(",")) };
  if ((m = EVERY_N.exec(f.text)) && numOf(m[1]) >= 1) return { ...at(m), every: { n: numOf(m[1]), unit: UNIT(m[2]) }, own: UNIT(m[2]) === "week" };
  if ((m = EVERY_GAP.exec(f.text))) return { ...at(m), every: { n: 2, unit: UNIT(m[1] ?? m[2]) } };
  if ((m = EVERY_ONE.exec(f.text))) return { ...at(m), every: { n: 1, unit: "week" } };
  if ((m = EVERY_PART.exec(f.text))) return { ...at(m), every: { n: 1, unit: "day" } };
  if ((m = ALL.exec(f.text))) return { ...at(m), byday: [0, 1, 2, 3, 4, 5, 6], every: { n: 1, unit: "day" } };
  if ((m = WORKDAYS.exec(f.text))) return { ...at(m), byday: [1, 2, 3, 4, 5] };
  if ((m = WEEKENDS.exec(f.text))) return { ...at(m), byday: [6, 0] };
  if ((m = A_WEEK.exec(f.text)) && numOf(m[1]) >= 1) return { ...at(m), byday: daysOfCodes(SPREAD[Math.min(7, numOf(m[1]))].split(",")) };
  if ((m = ADD_DAYS.exec(f.text))) return { ...at(m), add: listDays(m[1]) };
  if (!range && (m = ONLY_DAYS.exec(f.text) ?? TWO_DAYS.exec(f.text))) return { ...at(m), byday: listDays(m[1]) };
  return undefined;
}
