// "thêm 1 buổi tối nay", "+2 buổi", "bớt 1 buổi t6": sessions a line adds to an item or takes from it, each with the words that say
// which ones. Matches run on folded text; offsets are into the raw text. A total ("chỉ 3 buổi") is not read here.
import { fold } from "./fold";
import { numOf } from "./repeat";

export interface SaidSittings {
  /** How many; absent when the line gives no number ("thêm buổi tối nay"). */
  n?: number;
  drop?: true;
  /** One on each of the days. */
  daily?: true;
  /** "bỏ buổi này". */
  here?: true;
  /** No "thêm" nor "nữa" ("1 buổi tối nay"), or no "buổi" ("thêm tối nay"): sessions only when the words name a day. */
  weak?: true;
  /** When, how long and where, for the reader. */
  text: string;
}

/** Between two parts of one line: a comma that is no decimal, a semicolon, a new line, "và", "rồi", "and". */
export const BETWEEN = /\s*(?:,(?!\d)|[;\n])\s*(?:(?:và|rồi|and)\s+)?|\s+(?:và|va|rồi|and)\s+/iu;
const SEP_END = new RegExp(`(?:${BETWEEN.source})$`, "iu");

const NUMBER = "\\d{1,2}|mot|hai|doi|ba|bon|nam|sau|bay|tam|chin|muoi|vai|mot vai|an?|one|two|three|four|five|six|seven|eight|nine|ten|(?:a )?couple(?: of)?|(?:a )?few";
const ALL = "(?:tat ca|toan bo|het)(?: cac| nhung)?|cac|nhung|all(?: (?:of )?(?:the|my))?|the|my|every";
/** Adds on its own; the second list needs a number: "học buổi tối" is a time, "học 2 buổi tuần sau" adds. */
const ADD = "(?:them|cong|tang|bo sung|chen|nhet|add|plus|insert|\\+)(?: (?:them|len|vao|cho|up))*";
const MAKE = "(?:xep|tao|dat|len lich|hoc|on|lam|tap|create|schedule|book)(?: (?:them|vao|cho))*";
const DROP = "(?:bot|giam|cat|bo|xoa|huy|tru|nghi|loai|cut|drop|remove|delete|cancel|skip|minus|-)(?: (?:di|bot|bo|qua|out))*";
const SMALL = "(?: (?:cho|toi|minh|em|giup|khoang|tam|about|me|(?:moi|hang) (?:ngay|toi|sang|chieu|trua)))*";
const UNIT = "(?:(?:buoi|bui|sessions?|sittings?)(?: (?:hoc|on tap|on thi|lam viec|tap))?|(?:phien|lan|blocks?|times?|b)(?=$|[^a-z]))";
/** "3 buổi một tuần" is how often, "3 buổi tuần sau" is when. */
const RATE = "(?!\\s*(?:/|(?:mot|moi|hang|a|per|every|each)\\s)\\s*(?:tuan|week|thang|month)(?![a-z]))(?!\\s*tuan(?![a-z])(?!\\s*(?:nay|sau|toi|nua|ke)(?![a-z])))";
const CUE = new RegExp(
  `(?<![a-z\\d/.:])(?:(?:(?<add>${ADD})|(?<make>${MAKE})|(?<drop>${DROP}))${SMALL}\\s*)?(?:(?<all>${ALL})\\s+|(?<n>${NUMBER})\\s*(?=[a-z]))?(?<more>(?:more|extra|another|additional|one more|one extra|an extra)\\s+)?${UNIT}(?![a-z])(?<nua>(?:\\s+(?:nua|more))+(?![a-z]))?${RATE}`,
  "g",
);
/** Said of the item itself after its sessions: "thêm 1 buổi tối nay, dời buổi này sang mai". */
const OWN = /^(?:them|bot|giam|tang|doi|chuyen|lui|hoan|day|sua|dat ten|ten|gia han|keo dai|rut|move|rename|push|postpone|extend|shorten)(?![a-z])/;
/** "+1 t6", "thêm 1 tối nay": a count straight before a day is of sessions. */
const NO_UNIT = /((?:^|[\s,;])(?:[+-]|thêm|them|bớt|bot|add)\s*(?:\d{1,2}|một))\s+(?=(?:t[2-7]|thứ|cn|chủ nhật|chu nhat|tối|toi|sáng|sang|chiều|chieu|trưa|trua|mai|mốt|hôm nay|hom nay|cuối tuần|cuoi tuan|tuần (?:sau|này|tới)|tuan (?:sau|nay|toi)|tonight|tomorrow|next|this|on)(?!\p{L}))/giu;
/** "2 buổi cuối": the last ones, which a drop with no day takes. */
const LAST = /^(?:cuoi(?: cung)?|sau cung|last)$/;
/** What may stand before a count that says nothing itself. */
const LEAD = /^(?:[\s,;]|(?:cho|toi|minh|em|muon|can|hay|giup|hoc|on|lam|tap|xep|tao|voi|vao|i|want|need|to|please|can|you|let'?s|and|va|roi)(?![a-z]))*$/;
/** A count after these is a total or a move. */
const NOT_NEW = /(?<![a-z])(?:doi|chuyen|lui|hoan|day|move|postpone|sang|qua|chi|con|only|just|chia|thanh|tong|total|split|into|truoc|sau|moi|cu|lap|repeat|thu|cho|ten|title|name)(?: lai| vao| cong)?\s*$/;
const EACH = /(?<![a-z])(?:moi (?:buoi|lan)|(?:each|per|every|a) (?:session|time)|each)(?![a-z])/g;
const DAILY = /(?<![a-z])(?:(?:moi|hang|every|each)\s+(?=(?:ngay|hom|toi|sang|chieu|trua|dem|days?|morning|afternoon|evening|night)(?![a-z]))|daily(?![a-z])|\/\s*(?=ngay|day))(?:(?:ngay|hom|days?)(?![a-z]))?/g;
const TRAIL = /(?:[\s,.!;]|(?<![a-z])(?:nua|nhe|nha|di|giup|voi|luon|thoi|a|please|pls|more|vao|cho|too|va|roi|and|then))+$/;

const count = (word: string) => {
  const w = word.replace(/ of$/, "");
  if (/^(?:doi|vai|mot vai|(?:a )?couple)$/.test(w)) return 2;
  return /few$/.test(w) ? 3 : numOf(w);
};
/** `text` without what `re` finds in its folded form. */
function without(text: string, re: RegExp): string {
  const f = fold(text);
  let out = "", at = 0;
  for (const m of f.text.matchAll(re)) {
    out += `${text.slice(at, f.map[m.index])} `;
    at = f.map[m.index + m[0].length] ?? text.length;
  }
  return out + text.slice(at);
}
const tidy = (text: string) => {
  const bare = text.replace(/^[\s,;.]+|[\s,;.]+$/g, "").replace(/\s+/g, " ");
  const f = fold(bare), end = TRAIL.exec(f.text);
  // "tối" and "sáng" fold to words cut here, so only whole trailing particles go
  return (end ? bare.slice(0, f.map[end.index] ?? 0) : bare).replace(/^(?:vào|vao|cho|for|on|in|at|trong|of)\s+(?=\S)/iu, "").trim();
};

interface Cue { start: number; end: number; said: Omit<SaidSittings, "text"> }
/** Every count of new or dropped sessions in the folded line; offsets are into it. */
function cuesOf(text: string, f: ReturnType<typeof fold>): Cue[] {
  const at = (i: number) => f.map[i] ?? text.length;
  const cues: Cue[] = [];
  for (const m of f.text.matchAll(CUE)) {
    const g = m.groups!, own = text.slice(at(m.index), at(m.index + m[0].length)).toLowerCase(), before = f.text.slice(cues.at(-1)?.end ?? 0, m.index);
    // "bộ buổi sáng" is no "bỏ", "sau buổi học" no six, "ở" and "on" no "ôn"
    if ((/^bo(?![a-z])/.test(g.drop ?? "") && !/^b[oỏ](?!\p{L})/u.test(own)) || (g.n === "sau" && !/sáu/.test(own) && !g.add && !g.drop)) continue;
    // "dời buổi này" is no "đôi buổi"
    if (g.n === "doi" && !/đôi/.test(own) && !g.add && !g.drop) continue;
    const verb = !!(g.add || g.drop || g.more || g.nua);
    if (!verb && !g.n) continue;
    if (g.make && !g.n) continue;
    // without a verb of its own, or with one that could be the task's
    if (!g.add && !g.drop && NOT_NEW.test(before)) continue;
    if (/^(?:b|times?|lan|phien|blocks?)$/.test(m[0].trim().split(/\s+/).at(-1)!) && !g.n && !g.more) continue;
    const last = cues.at(-1)?.said;
    const drop = !!g.drop || (!g.add && !verb && !!last?.drop);
    cues.push({
      start: m.index,
      end: m.index + m[0].length,
      said: { ...(g.n || g.more ? { n: g.n ? count(g.n) : 1 } : {}), ...(drop && { drop: true as const }), ...(!verb && !g.make?.includes("them") && !last && { weak: true as const }) },
    });
  }
  return cues;
}

/** The sessions a line adds or takes away, and the words left for the item itself; undefined when it says none. */
export function sittingsIn(raw: string): { rest: string; said: SaidSittings[] } | undefined {
  const text = raw.normalize("NFC").replace(/−|–/g, "-").replace(NO_UNIT, "$1 buổi ");
  const f = fold(text);
  const at = (i: number) => f.map[i] ?? text.length;
  const cues = cuesOf(text, f);
  if (!cues.length) {
    const m = /^(?:hoc |lam |on |tap )?(?:them|add|\+)\s*(?=\S)/.exec(f.text);
    return m ? { rest: "", said: [{ weak: true, text: tidy(text.slice(at(m[0].length))) }] } : undefined;
  }
  const head = text.slice(0, at(cues[0].start));
  // "tối nay thêm 1 buổi": the words before the first count are its own up to a comma; before that they are about the item
  const parts = head.split(BETWEEN);
  const near = SEP_END.test(head) ? "" : (parts.pop() ?? "");
  let rest = near ? head.slice(0, head.length - near.length) : head;
  const lead = LEAD.test(fold(near).text) ? "" : near;
  const own: string[] = [];
  const said = cues.map(({ end, said: s }, i): SaidSittings => {
    let words = text.slice(at(end), i + 1 < cues.length ? at(cues[i + 1].start) : text.length);
    for (const sep = new RegExp(BETWEEN.source, "giu"); ; ) {
      const cut = sep.exec(words);
      if (!cut) break;
      if (OWN.test(fold(words.slice(cut.index + cut[0].length)).text)) {
        own.push(words.slice(cut.index + cut[0].length));
        words = words.slice(0, cut.index);
        break;
      }
    }
    if (i === 0) words = `${lead} ${words}`;
    const inCue = f.text.slice(cues[i].start, end);
    const daily = !!s.n && (fold(words).text.match(DAILY) ?? inCue.match(DAILY));
    // "thêm mỗi tối 1 buổi": the part of the day is inside the count
    const part = /(?:moi|hang) (toi|sang|chieu|trua)/.exec(inCue)?.[1];
    if (part) words = `${{ toi: "tối", sang: "sáng", chieu: "chiều", trua: "trưa" }[part]} ${words}`;
    words = without(words, EACH);
    if (daily) words = without(words, DAILY);
    const said = tidy(words), left = s.drop && LAST.test(fold(said).text) ? "" : said;
    const here = !!s.drop && /^(?:nay|this)$/.test(fold(left).text);
    return { ...s, ...(daily && { daily: true as const }), ...(here && { here: true as const }), text: here ? "" : left };
  });
  // "tối nay, thêm 1 buổi": with nothing said beside the count, the words before the comma are its own
  if (said.length === 1 && !said[0].text && !said[0].here && tidy(rest)) [said[0].text, rest] = [tidy(rest), ""];
  return { rest: [tidy(rest), ...own.map(tidy)].filter(Boolean).join(", "), said };
}

/** A new task's line cut before the sessions added to it: "viết luận sáng mai, thêm 1 buổi tối nay". Only after a comma or "và": "học thêm 2 buổi" is a task. */
export function laterSittings(text: string): [task: string, sittings: string] | undefined {
  for (const m of text.matchAll(new RegExp(BETWEEN.source, "giu"))) {
    const tail = text.slice(m.index + m[0].length), found = sittingsIn(tail);
    if (m.index && found && !found.rest && found.said.every((s) => !s.weak) && !sittingsIn(text.slice(0, m.index))) return [text.slice(0, m.index), tail];
  }
  return undefined;
}
