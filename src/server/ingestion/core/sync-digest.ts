import type { SessionSource } from "../../generated/prisma";
import type {
  IngestedSessionType,
  DigestKind,
  DigestItem,
  DigestNotification,
  ConflictCheck,
} from "./types";

/**
 * Per-sync-run notification digest: a run records every change here and, once
 * it finishes, raises at most one notification per item type and one
 * sync-conflict check per (source, type). Pure: no I/O, no clock.
 */

/** Accumulates one run's changes; `drain` hands them over and empties it. */
export class SyncDigest {
  private items: DigestItem[] = [];
  private checks = new Map<string, ConflictCheck>();

  /**
   * @param startedAt before the run's first write; blocks written since count
   *                  as "just synced".
   */
  constructor(readonly startedAt: Date) {}

  /**
   * Record a change. `source` names it in the notification title and marks
   * created/updated blocks for the conflict pass.
   */
  add(item: DigestItem, source?: SessionSource): void {
    this.items.push(source ? { ...item, source } : item);
    // A TASK is placed by the scheduler, never a fixed block: nothing to clash-check.
    if (source && item.kind !== "removed" && item.type !== "TASK") {
      this.checks.set(`${source}:${item.type}`, { source, type: item.type });
    }
  }

  get size(): number {
    return this.items.length;
  }

  /** Every (source, type) that got a created/updated block this run. */
  conflictChecks(): ConflictCheck[] {
    return [...this.checks.values()];
  }

  drain(): DigestItem[] {
    const out = this.items;
    this.items = [];
    this.checks = new Map();
    return out;
  }

  /** zen: a run is kept as JSON while it lasts, so that closing the app loses no notice. */
  toJSON() {
    return { startedAt: this.startedAt, items: this.items, checks: this.conflictChecks() };
  }

  /** zen: the run a JSON copy describes. */
  static from(json: ReturnType<SyncDigest["toJSON"]>): SyncDigest {
    const date = (d: Date | null) => d && new Date(d);
    const run = new SyncDigest(new Date(json.startedAt));
    run.items = json.items.map((i) => ({ ...i, startsAt: date(i.startsAt), endsAt: date(i.endsAt) }));
    for (const c of json.checks) run.checks.set(`${c.source}:${c.type}`, c);
    return run;
  }
}

/** zen: a class gone from one week and new in another was moved: one change, not one removed and one added.
 *  shortcut: both weeks must come in one run; one moved past the five weeks of a quick refresh still reads as removed, then added. Keep removals a day if that confuses. */
function pairMoved(items: readonly DigestItem[]): DigestItem[] {
  const out = [...items];
  for (const gone of items) {
    if (gone.type !== "LECTURE" || gone.kind !== "removed") continue;
    const at = out.findIndex((i) => i.type === "LECTURE" && i.kind === "created" && i.title === gone.title);
    if (at < 0) continue;
    out[at] = { ...out[at], kind: "updated" };
    out.splice(out.indexOf(gone), 1);
  }
  return out;
}

/** The types a notification is grouped under. A `TASK` reads as an assignment. */
type DigestType = Exclude<IngestedSessionType, "TASK">;

/** The `<thing>` of a group row's `eventName`, typed so it is a known name. */
const GROUP_PREFIX = {
  ASSIGNMENT: "assignment",
  EXAM: "exam",
  LECTURE: "lecture",
} as const satisfies Record<DigestType, string>;

function digestTypeOf(type: IngestedSessionType): DigestType {
  return type === "TASK" ? "ASSIGNMENT" : type;
}

/** Inbox order: the rarest, most time-critical first. */
const TYPE_ORDER: readonly DigestType[] = ["EXAM", "ASSIGNMENT", "LECTURE"];

/** Singular, plural, and the singular's indefinite article. */
const NOUN: Record<DigestType, [string, string, string]> = {
  EXAM: ["exam", "exams", "an"],
  ASSIGNMENT: ["assignment", "assignments", "an"],
  LECTURE: ["lecture", "lectures", "a"],
};

/**
 * "3 new exams" / "2 exam changes" / "2 exams removed". `alone` (the title's
 * only phrase, count 1) reads "a new exam" instead — digits stay in a list so
 * "2 new lectures, 1 lecture removed" doesn't mix in "a lecture".
 */
function phrase(
  type: DigestType,
  kind: DigestKind,
  n: number,
  alone: boolean,
): string {
  const [one, many, article] = NOUN[type];
  const count =
    alone && n === 1 ? (kind === "created" ? "a" : article) : `${n}`;
  if (kind === "created") return `${count} new ${n === 1 ? one : many}`;
  if (kind === "updated") {
    return `${count} ${one} ${n === 1 ? "change" : "changes"}`;
  }
  return `${count} ${n === 1 ? one : many} removed`;
}

/** Where each type normally comes from; only an off-default source is named. */
const DEFAULT_SOURCE: Record<DigestType, SessionSource> = {
  EXAM: "PORTAL",
  ASSIGNMENT: "LMS",
  LECTURE: "PORTAL",
};

/**
 * " on LMS" when every item came from LMS but the type usually doesn't (the
 * LMS also lists exams), so portal and LMS rows never share a title.
 */
function onSource(type: DigestType, items: readonly DigestItem[]): string {
  const sources = new Set(items.map((i) => i.source));
  if (sources.size !== 1) return "";
  const [source] = sources;
  return source === "LMS" && DEFAULT_SOURCE[type] !== "LMS" ? " on LMS" : "";
}

/**
 * The session a row opens on the calendar: the soonest upcoming live one,
 * else the latest past one. `null` when every item was removed.
 */
function representative(
  items: readonly DigestItem[],
  now: Date,
): (DigestItem & { sessionId: string }) | null {
  const live = items.filter(
    (i): i is DigestItem & { sessionId: string } => i.sessionId !== null,
  );
  if (live.length === 0) return null;
  const t = (i: DigestItem) => i.startsAt?.getTime() ?? Number.NaN;
  const upcoming = live
    .filter((i) => t(i) >= now.getTime())
    .sort((a, b) => t(a) - t(b));
  if (upcoming.length > 0) return upcoming[0];
  const past = live
    .filter((i) => !Number.isNaN(t(i)))
    .sort((a, b) => t(b) - t(a));
  return past[0] ?? live[0];
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The next step, one short sentence — never a source label or sync boilerplate. */
function nextStep(type: DigestType, kind: DigestKind, one: boolean): string {
  if (kind === "removed")
    return one
      ? "It's gone from your calendar."
      : "They're gone from your calendar.";
  if (kind === "updated") return "See what changed.";
  if (type === "ASSIGNMENT") {
    return one ? "We planned time for it." : "We planned time for them.";
  }
  if (type === "EXAM") return "We planned your revision.";
  return "Check your timetable.";
}

/**
 * One notification per item type the run touched, e.g. "3 new lectures,
 * 2 lecture changes, 1 lecture removed" with a one-line next step. `eventName` uses
 * the most significant kind (created > updated > removed); a one-item row
 * keeps its `eventEndsAt`.
 */
export function digestNotifications(
  items: readonly DigestItem[],
  now: Date,
): DigestNotification[] {
  const out: DigestNotification[] = [];
  const grouped = pairMoved(items).map((i) => ({ ...i, type: digestTypeOf(i.type) }));
  for (const type of TYPE_ORDER) {
    const ofType = grouped.filter((i) => i.type === type);
    if (ofType.length === 0) continue;

    const kinds: DigestKind[] = ["created", "updated", "removed"];
    const counts = kinds
      .map((k) => [k, ofType.filter((i) => i.kind === k).length] as const)
      .filter(([, n]) => n > 0);
    const parts = counts.map(([k, n]) =>
      phrase(type, k, n, counts.length === 1),
    );

    const one = ofType.length === 1;
    const rep = representative(ofType, now);
    const sessionId = rep?.sessionId ?? null;
    const kind = ofType.some((i) => i.kind === "created")
      ? "created"
      : ofType.some((i) => i.kind === "updated")
        ? "updated"
        : "removed";
    out.push({
      sessionId,
      title: capitalize(`${parts.join(", ")}${onSource(type, ofType)}`),
      content: nextStep(type, kind, one),
      // A group points at its representative, so its day is that session's.
      eventEndsAt: one ? ofType[0].endsAt : (rep?.endsAt ?? null),
      eventName: `${GROUP_PREFIX[type]}.group_${kind}`,
      materializeSession: false,
    });
  }
  return out;
}
