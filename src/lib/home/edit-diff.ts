import { zonedDate } from "@/core";
import type { Session } from "@/shared";
import { format } from "date-fns";
import { clock, DAY1, minsText, plusDays, wdmOf, weekdayOf } from "@/lib/home/edit";
import { isDueMark, kindOf } from "@/lib/home/kind";
import { t } from "@/lib/i18n";

const dayOf = (d: Date) => format(d, "yyyy-MM-dd");
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

/** The end of a sitting; past midnight it names its day: "00:00 tomorrow", never "24:00" (mockups/app.js `endText`). */
function endText(day: string, end: number, today: string): string {
	if (end < DAY1) return clock(end);
	const next = plusDays(day, 1);
	const at = clock(end - DAY1);
	return next === plusDays(today, 1) ? t("{time} tomorrow", { time: at }) : `${at} ${weekdayOf(next)}`;
}

/** "T4 16/12, 21:00 to 22:30"; a due marker reads "T4 16/12, due 23:59", a holiday "T4 16/12, all day". Empty without a time. */
export function whenText(s: Session, tz: string, today: string): string {
	if (!s.scheduledStartTime) return "";
	const at = zonedDate(s.scheduledStartTime, tz);
	const from = minutesOf(at);
	const day = dayOf(at);
	const kind = kindOf(s);
	const body =
		kind === "hol"
			? t("all day")
			: isDueMark(s)
				? t("due {date}", { date: clock(from) })
				: t("{from} to {to}", { from: clock(from), to: endText(day, from + s.durationMinutes, today) });
	return `${wdmOf(day)}, ${body}`;
}

/** "Due T6 16/12, 23:59", or null without a deadline. */
export function dueText(s: Session, tz: string): string | null {
	if (!s.deadline) return null;
	const at = zonedDate(s.deadline, tz);
	return `${t("Due")} ${wdmOf(dayOf(at))}, ${clock(minutesOf(at))}`;
}

/** One changed line of the sheet: its new text and the old one. */
export interface Change {
	field: "when" | "due" | "title" | "place" | "note" | "remind";
	now: string;
	was: string | null;
}

/** A session's own reminder in words; null when it has none of its own and takes the default. */
const remindText = (minutes: number[] = []): string | null =>
	minutes.length ? (minutes.some((m) => m > 0) ? t("Remind {when} before", { when: minutes.filter((m) => m > 0).map(minsText).join(", ") }) : t("No reminder")) : null;

/** The lines `after` changes against `before`, one per field of the sheet. */
export function changesOf(before: Session, after: Session, tz: string, today: string): Change[] {
	const out: Change[] = [];
	if (before.scheduledStartTime !== after.scheduledStartTime || before.durationMinutes !== after.durationMinutes)
		out.push({ field: "when", now: whenText(after, tz, today), was: whenText(before, tz, today) || null });
	if ((before.deadline ?? null) !== (after.deadline ?? null)) out.push({ field: "due", now: dueText(after, tz) ?? t("Deadline removed"), was: dueText(before, tz) });
	if (before.title !== after.title) out.push({ field: "title", now: after.title, was: before.title });
	if ((before.location ?? null) !== (after.location ?? null)) out.push({ field: "place", now: after.location ?? t("Place removed"), was: before.location ?? null });
	if ((before.note ?? null) !== (after.note ?? null)) out.push({ field: "note", now: after.note ? t("Note updated") : t("Note removed"), was: null });
	const [had, has] = [before, after].map((s) => remindText(s.reminderMinutes));
	if (had !== has && has) out.push({ field: "remind", now: has, was: had });
	return out;
}

/** What the change says in words: "Move to T4 16/12", "Lengthen 30 min", "Due T6 18/12". */
export function saidOf(before: Session, after: Session, tz: string): string[] {
	const out: string[] = [];
	if (before.scheduledStartTime !== after.scheduledStartTime && after.scheduledStartTime) {
		const at = zonedDate(after.scheduledStartTime, tz);
		const was = before.scheduledStartTime ? dayOf(zonedDate(before.scheduledStartTime, tz)) : null;
		out.push(t("Move to {when}", { when: was === dayOf(at) ? clock(minutesOf(at)) : wdmOf(dayOf(at)) }));
	}
	const diff = after.durationMinutes - before.durationMinutes;
	if (diff) out.push(diff > 0 ? t("Lengthen {len}", { len: minsText(diff) }) : t("Shorten {len}", { len: minsText(-diff) }));
	if ((before.deadline ?? null) !== (after.deadline ?? null)) out.push(after.deadline ? t("Due {day}", { day: wdmOf(dayOf(zonedDate(after.deadline, tz))) }) : t("Deadline removed"));
	if (before.title !== after.title) out.push(t("Rename to {title}", { title: after.title }));
	if (before.note !== after.note) out.push(after.note ? t("Note updated") : t("Note removed"));
	if (before.location !== after.location) out.push(after.location ? t("Place {place}", { place: after.location }) : t("Place removed"));
	const remind = remindText(after.reminderMinutes);
	if (remind && remind !== remindText(before.reminderMinutes)) out.push(remind);
	return out;
}

/** Said changes as one sentence: the first as written, the rest in lower case. */
export const sentence = (said: string[]) => said.map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)).join(", ");

/** A sitting for the delete question: minutes on one clock. */
export interface ScopeRow {
	id: string;
	start: number;
	end: number;
	done: boolean;
}

/**
 * How far a delete may reach: this sitting, or it and every later one not done or ended. A row with no later sitting
 * asks nothing.
 */
export function deleteScopes(rows: ScopeRow[], id: string, now: number): { key: "one" | "later"; ids: string[] }[] {
	const own = rows.find((r) => r.id === id);
	if (!own) return [{ key: "one", ids: [id] }];
	const later = rows.filter((r) => r === own || (r.start >= own.start && !r.done && r.end > now));
	const one = { key: "one" as const, ids: [id] };
	return later.length > 1 ? [one, { key: "later", ids: later.map((r) => r.id) }] : [one];
}

/** "21:30" and "22:00" when a moved task stays on its day, else both with the day: "T2 21:30", "T4 20:00". */
export function movedTimes(m: { from: string; to: string }, tz: string): { from: string; to: string } {
	const a = zonedDate(m.from, tz);
	const b = zonedDate(m.to, tz);
	const same = dayOf(a) === dayOf(b);
	const at = (d: Date) => `${same ? "" : `${wdmOf(dayOf(d))} `}${clock(minutesOf(d))}`;
	return { from: at(a), to: at(b) };
}
