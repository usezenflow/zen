import { type CreateSessionInput, type Session, type SessionSource, type SessionType, sanitizeNoteHtml } from "@/shared";
import { isSameDay } from "date-fns";
import { dayLabel, hm } from "@/lib/day-label";

/** The end of a span: its clock, with its day when the end falls on a later day than the start. */
export const endLabel = (start: Date, end: Date, now: Date) => (isSameDay(start, end) ? hm(end) : `${hm(end)} ${dayLabel(end, now)}`);

/** The session detail sheet opens tall, with no peek to drag up from. */
export const SESSION_DETAIL_SNAP_POINTS = ["92%"];

/** Chip kinds that already have a field of the detail (time, place, note, prep, warnings) or are noise. */
const SHOWN_ELSEWHERE = new Set(["place", "fixed", "note", "repeat", "warn", "bad", "length", "link"]);

/** What the read-only detail sheet shows: an add draft, or the session an edit or delete targets. */
export interface SessionDetail {
	/** The saved session's id, to load its prep links; null for a draft. */
	id: string | null;
	title: string;
	type: SessionType;
	/** ISO start, or null before a slot is found. */
	start: string | null;
	durationMinutes: number;
	location: string | null;
	/** The note as HTML, sanitised; null when empty. */
	note: string | null;
	/** The lecture, exam or assignment a draft prepares for. */
	prep: PrepTarget | null;
	/** Placement warnings, shown in amber. */
	warnings: string[];
	/** ISO deadline of a task or assignment, or null. */
	deadline?: string | null;
	/** Ends after its deadline: the time shows in red. */
	late?: boolean;
	/** Where the session came from: LMS, portal or a phone calendar. */
	source?: SessionSource | null;
	/** Other facts: the deadline, the part of the day, a pending change. */
	facts: string[];
	/** Reminders before start, minutes; a draft's are its own. */
	reminderMinutes?: number[];
	/** The saved session the sheet edits; null for a draft. */
	session?: Session | null;
}

export interface PrepTarget {
	title: string;
	type: SessionType;
}

/** The detail of a saved session. `facts` carries an edit's pending changes. */
export function detailOfSession(s: Session, facts: string[] = []): SessionDetail {
	return {
		id: s.id,
		title: s.title,
		type: s.type,
		start: s.scheduledStartTime,
		durationMinutes: s.durationMinutes,
		location: s.location,
		note: sanitizeNoteHtml(s.note) || null,
		prep: null,
		warnings: [],
		facts,
		deadline: s.deadline,
		late: s.late,
		source: s.source,
		reminderMinutes: s.reminderMinutes,
		session: s,
	};
}

/** The fields of a draft the detail reads: a create input, or a line with no item yet. */
export type DraftLike = Pick<CreateSessionInput, "title" | "type" | "durationMinutes"> & {
	location?: string | null;
	/** HTML, sanitised on the way in. */
	note?: string | null;
	prep?: PrepTarget | null;
	/** The placed slot runs past the deadline. */
	late?: boolean;
	reminderMinutes?: number[];
	/** ISO deadline of a task, or null. */
	deadline?: string | null;
};

/**
 * The detail of an add draft. Its chips split into the warnings and the facts; the chips of time, place, note and prep already have a field of their own.
 */
export function detailOfDraft(item: DraftLike, start: string | null, chips: { kind: string; label: string }[], caption?: string): SessionDetail {
	return {
		id: null,
		title: item.title,
		type: item.type,
		start,
		durationMinutes: item.durationMinutes,
		location: item.location ?? null,
		note: sanitizeNoteHtml(item.note) || null,
		late: !!item.late,
		reminderMinutes: item.reminderMinutes,
		deadline: item.deadline ?? null,
		prep: item.prep ?? null,
		warnings: chips.flatMap((c) => (c.kind === "warn" ? [c.label] : [])),
		facts: [...chips.flatMap((c) => (SHOWN_ELSEWHERE.has(c.kind) ? [] : [c.label])), ...(caption ? [caption] : [])],
	};
}

/**
 * Calendar route that opens a session's detail sheet. The calendar screen reads
 * `open` and fetches the session.
 */
export function sessionEditHref(sessionId: string): string {
	return `/?open=${encodeURIComponent(sessionId)}`;
}
