import { zonedWallClockToUtc } from "@/core";
import type { Clock, NluAddKind, SessionType, SessionWindow } from "@/shared";
import { floorDuration, roundDuration, SLOT_MINUTES, URGENT_MS } from "@/shared";
import { type BulkCreateItem, type BulkCreateItemResult, MAX_BULK_SESSIONS } from "@/api/bulk";
import type { PrepLink } from "./subjects";
import { DEFAULT_MINUTES } from "./vocab";

const FIXED_TYPE: Record<NluAddKind, SessionType> = {
	lecture: "LECTURE",
	exam: "EXAM",
	assignment: "ASSIGNMENT",
	dnd: "DND",
};

/** Session type of a fixed item: the model's kind, else DND. */
export const fixedTypeOf = (kind?: NluAddKind | null): SessionType => (kind ? FIXED_TYPE[kind] : "DND");

/** One typed line plus whatever the model read from it; every hint is optional. */
export interface Line {
	title: string;
	type?: SessionType;
	minutes?: number;
	/** The length is the reader's guess, not the user's words. */
	minutesInferred?: boolean;
	deadline?: Date;
	notBefore?: Date;
	windows?: SessionWindow[];
	clocks?: Clock[];
	/** Local `YYYY-MM-DD` days; the task goes on any of them. */
	days?: string[];
	location?: string;
	note?: string;
	start?: Date;
	reminderMinutes?: number[];
	rrule?: string;
	/** Rows of one recurring task share a key: one plan on the server. */
	planKey?: string;
	/** Cut the task into this many sittings; the server splits it. */
	parts?: number;
	/** Length of one sitting, from the words ("2 hours each"); dropped when the length is edited below it. */
	sittingMinutes?: number;
	/** Sittings the student fixed in the preview, kept as they are; the server places the rest of the work. */
	sittings?: { start: string; durationMinutes: number }[];
	/** The user's edits of the sittings of a split task, in order. */
	blocks?: { minutes: number; notBefore?: Date }[];
	/** The lecture, exam or assignment this task prepares for. */
	prepFor?: PrepLink;
	/** The subject a `cho @query` named that matches nothing; the line cannot be sent. */
	prepMiss?: string;
}

/** Where a length came from: typed, the title's learned median, or the type default. */
export type LengthSource = "typed" | "usual" | "default";

/** What buildItems filled in for one line. */
export interface LineSource {
	lengthSource: LengthSource;
	deadlineDefaulted: boolean;
	/** The linked session had started by `now`, so the link was dropped. */
	prepDropped?: boolean;
}

export interface Items {
	items: BulkCreateItem[];
	/** Line of each item: item `i` is line `i`, since a long task goes out whole. */
	owner: number[];
	/** One per line, same order as the lines. */
	sources: LineSource[];
}

/** Deadline of a task with none stated: a week out. */
export const DEFAULT_DEADLINE_DAYS = 7;
/** The server takes no deadline further out. */
export const MAX_DEADLINE_DAYS = 120;
const lastMinuteOf = (now: Date, days: number): Date => new Date(new Date(now.getTime() + (days - 1) * 86_400_000).setHours(23, 59, 0, 0));
/** 23:59 on the last whole day of the default week. */
export const defaultDeadline = (now: Date): Date => lastMinuteOf(now, DEFAULT_DEADLINE_DAYS);
/** Longest task a line may ask for: a full day, cut into sittings. */
export const MAX_LINE_MINUTES = 24 * 60;

/** Sittings on the user's wall clock as the server takes them: ISO instants, each with its length in minutes. */
export const sittingsOf = (slots: { start: Date; end: Date }[], tz: string): { start: string; durationMinutes: number }[] =>
	slots.map(({ start, end }) => {
		const at = zonedWallClockToUtc(start, tz);
		return { start: at.toISOString(), durationMinutes: Math.round((zonedWallClockToUtc(end, tz).getTime() - at.getTime()) / 60_000) };
	});

/** Turns each line into one item to send: a bare title is a complete task, the server places it, late if it must. */
export function buildItems(lines: Line[], now: Date, median: (title: string) => number | undefined = () => undefined): Items {
	const items: BulkCreateItem[] = [];
	const sources: LineSource[] = [];
	for (const line of lines) {
		const given = line.type ?? "TASK";
		// A fixed type with no start has no time to pin it to: it goes out as a task the engine places.
		const type = !line.start && given !== "TASK" && given !== "ASSIGNMENT" ? "TASK" : given;
		// A task or an assignment is a flexible row; a start pins it. The rest are fixed blocks.
		const flexible = type === "TASK" || type === "ASSIGNMENT";
		const guessed = line.minutes != null && !!line.minutesInferred;
		const usual = line.minutes == null ? median(line.title) : undefined;
		let minutes = roundDuration(line.minutes ?? usual ?? DEFAULT_MINUTES[type]);
		// A guessed length gives way to the time said. A repeat's is today's window only, and the server sizes each day.
		if (guessed && line.deadline && !line.start && !line.rrule) {
			// An urgent line starts at now, down to 5 minutes; otherwise from the next slot, in whole slots (at least one).
			if (line.deadline.getTime() - now.getTime() < URGENT_MS) {
				minutes = Math.min(minutes, floorDuration((line.deadline.getTime() - now.getTime()) / 60_000));
			} else {
				const slot = SLOT_MINUTES * 60_000;
				const from = Math.max(Math.ceil(now.getTime() / slot) * slot, line.notBefore?.getTime() ?? 0);
				minutes = Math.min(minutes, Math.max(SLOT_MINUTES, Math.floor((line.deadline.getTime() - from) / slot) * SLOT_MINUTES));
			}
		}
		const started = !!line.prepFor && line.prepFor.startsAt.getTime() <= now.getTime();
		const prep = started ? undefined : line.prepFor;
		const lengthSource: LengthSource = line.minutes != null && !guessed ? "typed" : usual != null ? "usual" : "default";
		sources.push({
			lengthSource,
			deadlineDefaulted: flexible && !line.deadline && !prep,
			...(started ? { prepDropped: true } : {}),
		});
		if (!flexible && line.start) {
			items.push({
				type,
				title: line.title,
				durationMinutes: minutes,
				scheduledStartTime: line.start.toISOString(),
				...(line.rrule && (type === "DND" || type === "LECTURE") ? { rrule: line.rrule } : {}),
				...(line.location ? { location: line.location } : {}),
				...(line.note ? { note: line.note } : {}),
				...(line.reminderMinutes ? { reminderMinutes: line.reminderMinutes } : {}),
			} as BulkCreateItem);
			continue;
		}
		// A deadline past the cap becomes the cap, at 23:59 of its last whole day.
		const cap = lastMinuteOf(now, MAX_DEADLINE_DAYS).getTime();
		const deadline = new Date(Math.min((line.deadline ?? prep?.startsAt ?? defaultDeadline(now)).getTime(), cap));
		// Only a stated not-before goes out: the server adds its own lead.
		const notBefore = line.notBefore;
		const base = {
			type,
			title: line.title,
			deadline: deadline.toISOString(),
			...(lengthSource !== "typed" ? { durationGuessed: true } : {}),
			...(line.windows?.length ? { windows: line.windows } : {}),
			...(line.clocks?.length ? { clocks: line.clocks } : {}),
			...(line.days?.length ? { days: line.days } : {}),
			...(line.location ? { location: line.location } : {}),
			...(line.note ? { note: line.note } : {}),
			...(line.reminderMinutes ? { reminderMinutes: line.reminderMinutes } : {}),
			...(prep ? { prepForSessionId: prep.sessionId } : {}),
			...(type === "TASK" && line.rrule ? { rrule: line.rrule } : {}),
			...(line.planKey ? { planKey: line.planKey } : {}),
			...(!line.start && line.sittings?.length ? { sittings: line.sittings } : {}),
		} as const;
		// The server rejects a sitting longer than the task: check against the length actually sent.
		const sitting = (sent: number) => (line.sittingMinutes && line.sittingMinutes <= sent ? { sittingMinutes: line.sittingMinutes } : {});
		// A flexible line with a start is pinned: the server keeps the start and does not place it.
		if (line.start) {
			items.push({ ...base, durationMinutes: minutes, scheduledStartTime: line.start.toISOString() } as BulkCreateItem);
			continue;
		}
		// Due in under 30 minutes: it starts at now, for the minutes left.
		if (deadline.getTime() - now.getTime() < 30 * 60_000 && !line.rrule) {
			const left = floorDuration((deadline.getTime() - now.getTime()) / 60_000);
			items.push({ ...base, durationMinutes: Math.min(minutes, left), ...sitting(Math.min(minutes, left)) } as BulkCreateItem);
		} else {
			items.push({
				...base,
				durationMinutes: minutes,
				...sitting(minutes),
				...(notBefore ? { notBefore: notBefore.toISOString() } : {}),
				...(line.parts ? { parts: line.parts } : {}),
				...(line.blocks
					? { blocks: line.blocks.map((block) => ({ minutes: block.minutes, ...(block.notBefore ? { notBefore: block.notBefore.toISOString() } : {}) })) }
					: {}),
			} as BulkCreateItem);
		}
	}
	return { items, owner: items.map((_, i) => i), sources };
}

/**
 * Sends items in groups of `MAX_BULK_SESSIONS`; each result keeps its item index across groups.
 * Once a group is saved, a later one that fails is reported as errors: throwing would make "Try again" save the first group twice.
 */
export async function bulkInChunks(
	items: BulkCreateItem[],
	send: (chunk: BulkCreateItem[]) => Promise<{ results: BulkCreateItemResult[] }>,
): Promise<BulkCreateItemResult[]> {
	const out: BulkCreateItemResult[] = [];
	for (let from = 0; from < items.length; from += MAX_BULK_SESSIONS) {
		const chunk = items.slice(from, from + MAX_BULK_SESSIONS);
		const { results } = await send(chunk).catch((e: Error) => {
			if (!from) throw e;
			return { results: chunk.map((_, index) => ({ index, status: "ERROR" as const, code: "FAILED", message: e.message })) };
		});
		out.push(...results.map((result) => ({ ...result, index: result.index + from })));
	}
	return out;
}

/** The results that belong to line `i`: every sitting of it, in order. */
export const resultsFor = (results: BulkCreateItemResult[] | null, i: number): BulkCreateItemResult[] => (results ?? []).filter((r) => r.index === i);

/** Later lines with the same title proposed on the same local day as an earlier one; the time is ignored. */
export const repeatLines = (titles: string[], results: BulkCreateItemResult[]): Set<number> => {
	const seen = new Set<string>();
	const out = new Set<number>();
	for (const [i, title] of titles.entries()) {
		const start = resultsFor(results, i).find((result) => result.status === "PROPOSED" && result.proposedStart);
		if (!start || start.status !== "PROPOSED" || !start.proposedStart) continue;
		const key = `${title.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ")}|${new Date(start.proposedStart).toDateString()}`;
		if (seen.has(key)) out.add(i);
		else seen.add(key);
	}
	return out;
};

/** Lines with at least one created item: a failed line is not learned from. */
export const createdLines = (results: BulkCreateItemResult[]): Set<number> =>
	new Set(results.filter((result) => result.status === "CREATED").map((result) => result.index));
