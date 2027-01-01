import { zonedDate } from "@/core";
import type { Clock, NluAddKind, ReaderPrep, SessionWindow } from "@/shared";
import { SLOT_MINUTES } from "@/shared";
// What the create screen places: one read line as a title, a day and time, and the fields that go with them.
import { addDays, startOfDay } from "date-fns";
import type { PrepLink } from "@/lib/palette/subjects";

export interface ReviewProposal {
	start: string | null;
	/** The dry-run start of each sitting of the line, in order. */
	starts?: (string | null)[];
	/** Sittings the server cut the line into. */
	total?: number;
	/** Per sitting: the slot ends after the deadline. */
	late?: boolean[];
	/** Per sitting: the slot overlaps a fixed session. */
	overlapsFixed?: boolean[];
	warnings?: string[];
	error?: string;
}

export function defaultMinutesForWindow(window?: SessionWindow | string | null): number {
	switch (window) {
		case "EARLY_MORNING":
			return 6 * 60;
		case "MORNING":
			return 9 * 60;
		case "NOON":
			return 12 * 60;
		case "AFTERNOON":
			return 14 * 60;
		case "NIGHT":
			return 20 * 60;
		case "MIDNIGHT":
			return 22 * 60;
		default:
			return 20 * 60;
	}
}

export function resolveItemStart(
	item: { startsAt?: string; deadline?: string; windows?: SessionWindow[]; durationMinutes?: number },
	proposal?: ReviewProposal,
	tz = "Asia/Ho_Chi_Minh",
	now = new Date(),
	index = 0,
): Date {
	const raw = item.startsAt ?? proposal?.start ?? null;
	if (raw) {
		try {
			const d = zonedDate(raw, tz);
			// Typed clocks round to the half hour: 15 minutes or more up, less down.
			d.setMinutes(Math.round(d.getMinutes() / SLOT_MINUTES) * SLOT_MINUTES, 0, 0);
			return d;
		} catch {
			// Fallback below if string isn't ISO
		}
	}
	if (item.deadline) {
		try {
			const dline = zonedDate(item.deadline, tz);
			const targetDay = dline.getTime() > now.getTime() ? dline : now;
			let targetMinutes = defaultMinutesForWindow(item.windows?.[0]);
			if (!item.windows?.length) {
				const dlineMinutes = dline.getHours() * 60 + dline.getMinutes();
				if (dlineMinutes > 0 && dlineMinutes < 20 * 60 && dlineMinutes !== 23 * 60 + 59) {
					const dur = item.durationMinutes ?? 60;
					// Floor, not round: rounding up could end the block after its deadline.
					targetMinutes = Math.floor(Math.max(8 * 60, dlineMinutes - dur) / SLOT_MINUTES) * SLOT_MINUTES;
				}
			}
			return new Date(targetDay.getFullYear(), targetDay.getMonth(), targetDay.getDate(), Math.floor(targetMinutes / 60), targetMinutes % 60);
		} catch {
			// Fallback below
		}
	}
	const h = 19 + (index % 3);
	const d = addDays(now, index % 3);
	return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, 0);
}

export interface Understood {
	/** The reader capture and item this came from. */
	reader?: { captureId: string; index: number };
	/** The line without what was read. */
	title: string;
	minutes?: number;
	/** `minutes` is a category default, not typed. */
	minutesInferred?: boolean;
	/** Length of one sitting, as the reader read it. */
	sittingMinutes?: number;
	day?: Date;
	/** Minutes after midnight. */
	time?: number;
	window?: SessionWindow;
	/** Every part, clock range and day the task may use, as read. */
	windows?: SessionWindow[];
	clocks?: Clock[];
	days?: string[];
	/** "after fri": the task may not start before this. */
	from?: { day?: Date; time?: number };
	/** Free text location. */
	place?: string;
	/** Free text note. */
	note?: string;
	reminders?: number[];
	rrule?: string;
	/** Rows of one recurring task share a key: one plan on the server. */
	planKey?: string;
	/** A day and time with no deadline word: a fixed block. */
	fixed?: boolean;
	/** The deadline when a start is set: `day`/`time` hold the start. */
	due?: { day?: Date; time?: number };
	/** The session type a fixed block creates; unset reads as DND. */
	kind?: NluAddKind;
	/** The lecture, exam or assignment an agent prep draft links to, as the server resolved it. */
	link?: PrepLink;
	/** An exam's prep plan, saved as a task. With no start, the exam is not saved: only the plan. */
	prep?: ReaderPrep;
	/** Shared by a read exam and the study items for it. */
	examKey?: string;
}

/** The deadline a line asks for: its day (today when only a time is given), at its time or the end of the day. */
export function deadlineOf(u: Understood, now: Date): Date | undefined {
	const d = u.fixed ? u.due : u;
	if (!d?.day && d?.time == null) return undefined;
	const day = d.day ?? startOfDay(now);
	if (d.time == null) return new Date(addDays(day, 1).getTime() - 1);
	const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(d.time / 60), d.time % 60);
	return !d.day && at <= now ? addDays(at, 1) : at;
}

/** The start of a fixed one-off block: its day at its time. */
export function fixedStartOf(u: Understood): Date | undefined {
	if (!u.fixed || !u.day || u.time == null) return undefined;
	return new Date(u.day.getFullYear(), u.day.getMonth(), u.day.getDate(), Math.floor(u.time / 60), u.time % 60);
}

/** The earliest start a line asks for, or undefined when it is past or not stated. */
export function notBeforeOf(u: Understood, now: Date): Date | undefined {
	if (!u.from) return undefined;
	const d = u.from.day ?? startOfDay(now);
	const m = u.from.time ?? 0;
	const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(m / 60), m % 60);
	return at > now ? at : undefined;
}
