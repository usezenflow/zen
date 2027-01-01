// Reader items as the placement the capture screen already runs (`Understood`), and the phone's clock as WC.
import { zonedDate, zonedWallClockToUtc } from "@/core";
import {
	type CreateTaskInput,
	MAX_TITLE_LENGTH,
	type NluAddKind,
	prepDue,
	type ReaderItem,
	type ReaderItemType,
	type ReaderPrep,
	type ReaderWC,
} from "@/shared";
import { DEFAULT_MINUTES } from "@/lib/palette/vocab";
import type { Understood } from "./placement";

const KIND: Record<ReaderItemType, NluAddKind | undefined> = {
	EXAM: "exam",
	LECTURE: "lecture",
	DND: "dnd",
	ASSIGNMENT: "assignment",
	TASK: undefined,
};

/** "YYYY-MM-DD HH:mm", or an ISO instant read as wall clock in `tz`, to a local day and minutes after midnight. */
export function parseStamp(s: string, tz: string): { day: Date; time: number } {
	if (s.includes("T")) {
		const d = zonedDate(s, tz);
		return {
			day: new Date(d.getFullYear(), d.getMonth(), d.getDate()),
			time: d.getHours() * 60 + d.getMinutes(),
		};
	}
	const [d, t = "00:00"] = s.split(" ");
	const [y, m, dd] = d.split("-").map(Number);
	const [h = 0, mi = 0] = t.split(":").map(Number);
	return { day: new Date(y, m - 1, dd), time: h * 60 + mi };
}

/** The reader's item as the `Understood` that placeAdds and the lines already render. */
export function understoodOfItem(it: ReaderItem & { reader?: Understood["reader"] }, tz: string): Understood {
	const u: Understood = {
		title: it.title,
		note: it.note ?? undefined,
		reminders: it.reminderMinutes ?? [],
	};
	u.minutes = it.durationMinutes;
	if (it.reader) u.reader = it.reader;
	if (it.prep) u.prep = it.prep;
	if (it.examKey) u.examKey = it.examKey;
	if (it.inferred.includes("durationMinutes")) u.minutesInferred = true;
	if (it.sittingMinutes) u.sittingMinutes = it.sittingMinutes;
	if (it.rrule) u.rrule = it.rrule;
	if (it.planKey) u.planKey = it.planKey;
	if (it.prepFor) u.link = { sessionId: it.prepFor.id, startsAt: new Date(it.prepFor.startsAt), kind: it.prepFor.type, subject: it.prepFor.title };
	if (it.location) u.place = it.location;
	if (it.windows?.length) {
		u.windows = it.windows;
		u.window = it.windows[0] as Understood["window"];
	}
	if (it.clocks?.length) u.clocks = it.clocks;
	if (it.days?.length) u.days = it.days;
	// A start and a deadline are read apart: a start keeps its deadline in `due`.
	if (it.startsAt) {
		const s = parseStamp(it.startsAt, tz);
		u.day = s.day;
		u.time = s.time;
		u.fixed = true;
		u.kind = KIND[it.type];
	}
	if (it.deadline) {
		const d = parseStamp(it.deadline, tz);
		// 23:59 is a date-only deadline
		const time = d.time !== 23 * 60 + 59 ? d.time : undefined;
		if (it.startsAt) u.due = { day: d.day, time };
		else {
			u.day = d.day;
			u.time = time;
			if (it.type !== "TASK") u.kind = KIND[it.type];
		}
	}
	if (it.type !== "TASK" && !u.kind) {
		u.kind = KIND[it.type];
	}
	if (it.notBefore) {
		const n = parseStamp(it.notBefore, tz);
		u.from = { day: n.day, time: n.time };
	}
	return u;
}

/** A non-empty read that finds nothing: the text as one default task (default length, no deadline). */
export function fallbackItem(text: string): ReaderItem {
	const raw = text.trim().split("\n")[0].slice(0, MAX_TITLE_LENGTH);
	const [first, ...rest] = Array.from(raw);
	return {
		type: "TASK",
		title: first ? first.toLocaleUpperCase("vi") + rest.join("") : "Task",
		durationMinutes: DEFAULT_MINUTES.TASK,
		confidence: 0,
		inferred: ["durationMinutes"],
		flags: [],
		alternatives: [],
		evidence: text,
		checked: false,
	};
}

/** The phone's clock, wall time. */
export function nowWC(now: Date = new Date()): ReaderWC {
	return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate(), h: now.getHours(), mi: now.getMinutes() };
}

const DAY_MS = 86_400_000;

/**
 * The prep task of an exam. With `start` it is due `prepDue` before the exam and tied to `examId`;
 * with only `day` (prep only) it is due at that day's 00:00. Undefined when the deadline has passed.
 */
export function prepTaskOf(prep: ReaderPrep, at: { start: Date; examId: string } | { day: string }, now: Date, tz: string): CreateTaskInput | undefined {
	let deadline: Date;
	if ("start" in at) deadline = prepDue(at.start, now);
	else {
		const [y, m, d] = at.day.split("-").map(Number);
		deadline = zonedWallClockToUtc(new Date(y, m - 1, d), tz);
	}
	if (deadline <= now) return undefined;
	const ref = "start" in at ? at.start : deadline;
	const notBefore = new Date(Math.max(now.getTime(), ref.getTime() - prep.startDays * DAY_MS));
	return {
		type: "TASK",
		title: prep.title,
		steps: prep.steps,
		durationMinutes: Math.max(30, Math.round(prep.workMinutes / 30) * 30),
		durationGuessed: true,
		deadline: deadline.toISOString(),
		notBefore: notBefore.toISOString(),
		...("examId" in at ? { prepForSessionId: at.examId } : {}),
	};
}
