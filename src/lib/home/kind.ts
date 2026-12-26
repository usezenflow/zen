import { zonedDate } from "@/core";
import type { Session } from "@/shared";
import { format } from "date-fns";
import type { Kind } from "@/components/ui/type-badge";
import { clock, DAY1, minsText, plusDays, weekdayOf } from "@/lib/home/edit";
import { t } from "@/lib/i18n";

/** The mockup kind of a sitting. A task that prepares for another session is "study". */
export function kindOf(s: Session): Kind {
	if (s.type === "LECTURE") return "lec";
	if (s.type === "ASSIGNMENT") return "asg";
	if (s.type === "EXAM") return "exam";
	if (s.type === "HOLIDAY") return "hol";
	if (s.type === "DND") return "dnd";
	return s.prepForSessionId ? "study" : "task";
}

/** An assignment that is only a due marker: no deadline, or it starts at its deadline. A placed one has a work slot. */
export const isDueMark = (s: Pick<Session, "type" | "deadline" | "scheduledStartTime">): boolean =>
	s.type === "ASSIGNMENT" && (!s.deadline || Date.parse(s.deadline) === Date.parse(s.scheduledStartTime ?? ""));

export function kindLabel(k: Kind): string {
	const labels: Record<Kind, string> = { lec: "Classes", asg: "Due", exam: "Exam", study: "Prep", task: "Personal task", dnd: "Busy", hol: "All day", danger: "", plain: "" }; // the last two are badge looks, never a session
	return t(labels[k]);
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const dayOf = (d: Date) => format(d, "yyyy-MM-dd");
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

/** Whether two sittings are of one prep plan. Tasks written one by one for the same event are apart. */
export const samePrep = (a: Session, b: Session): boolean =>
	a.id === b.id || (a.prepForSessionId === b.prepForSessionId && (a.planGroupId ?? null) === (b.planGroupId ?? null) && (!!a.planGroupId || a.source !== "USER"));

/** Whether a sitting shows on `day` (`YYYY-MM-DD`): it starts then, or the day before and runs past midnight. */
export function spansDay(s: Session, day: string, tz: string): boolean {
	if (!s.scheduledStartTime) return false;
	const start = zonedDate(s.scheduledStartTime, tz);
	const own = dayOf(start);
	return own === day || (plusDays(own, 1) === day && minutesOf(start) + s.durationMinutes > DAY1);
}

/**
 * The line under a title: the room of a class, the room and format of an exam, "LMS" for a due date, the sitting
 * of a prep or series session out of its `siblings`, otherwise the length. A sitting past midnight names the other
 * end first: "To 01:00 T3" on its day, "From 23:00 T2" on the next, `day` being the one shown.
 */
export function itemMeta(s: Session, siblings: Session[], tz: string, day?: string): string {
	const kind = kindOf(s);
	const room = s.location;
	if (kind === "lec") return room ? t("Room {room}", { room }) : "";
	if (kind === "exam") return [room && t("Room {room}", { room }), s.examFormat?.toLowerCase()].filter(Boolean).join(", ");
	if (isDueMark(s)) return s.source === "LMS" ? "LMS" : "";
	if (kind === "hol") return t("All day");
	const group = s.prepForSessionId ? (x: Session) => samePrep(x, s) : s.seriesId ? (x: Session) => x.seriesId === s.seriesId : null;
	const at = (x: Session) => Date.parse(x.scheduledStartTime ?? "");
	const sitting = group ? siblings.filter(group).sort((a, b) => at(a) - at(b)) : [];
	const part = sitting.length > 1 ? t("Session {i}/{n}", { i: sitting.findIndex((x) => x.id === s.id) + 1, n: sitting.length }) : "";
	if (!s.scheduledStartTime) return part || minsText(s.durationMinutes);
	const start = zonedDate(s.scheduledStartTime, tz);
	const startMin = minutesOf(start);
	if (startMin + s.durationMinutes <= DAY1) return part || minsText(s.durationMinutes);
	const own = dayOf(start);
	const other =
		day && day !== own
			? t("From {time} {day}", { time: clock(startMin), day: weekdayOf(own) })
			: t("To {time} {day}", { time: clock(startMin + s.durationMinutes), day: weekdayOf(plusDays(own, 1)) });
	return part ? `${other}, ${lower(part)}` : other;
}
