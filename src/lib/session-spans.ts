import { zonedDate } from "@/core";
import { type HolidayKind, holidayKind, type Session, type SessionType } from "@/shared";
import { differenceInCalendarDays, eachDayOfInterval, endOfWeek, startOfDay, startOfWeek } from "date-fns";
import { dateKey, WEEK_STARTS_ON } from "./month-date-math";

/** The fields a span needs. `title` names a holiday. */
export type SpanCandidate = Pick<Session, "id" | "type" | "scheduledStartTime" | "durationMinutes"> & { title?: string };

/** Bars per week row; a span that finds no free lane stays off the grid and in the day list. */
export const SPAN_LANES = 2;

/** First and last calendar day, in the user's zone, that a span covers. */
export interface SessionSpan {
	first: Date;
	last: Date;
}

/**
 * The days a session draws as a bar: every holiday, and a timed block of a day
 * or more that reaches a second calendar day. Shorter blocks, including ones
 * that cross midnight, keep their dot and the day tail.
 */
export function sessionSpan(s: SpanCandidate, tz: string): SessionSpan | null {
	if (!s.scheduledStartTime) return null;
	const endMs = Date.parse(s.scheduledStartTime) + s.durationMinutes * 60_000;
	const first = startOfDay(zonedDate(s.scheduledStartTime, tz));
	// The last minute is inside the block; an end at midnight does not add a day.
	const last = startOfDay(zonedDate(new Date(endMs - 1), tz));
	if (s.type === "HOLIDAY") return { first, last };
	return differenceInCalendarDays(last, first) >= 1 && s.durationMinutes >= 1440 ? { first, last } : null;
}

/** Position of `day` in the span, counted from 1, with the span's length; null when the span misses `day`. */
export function spanDay(span: SessionSpan, day: Date): { n: number; total: number } | null {
	const n = differenceInCalendarDays(day, span.first) + 1;
	const total = differenceInCalendarDays(span.last, span.first) + 1;
	return n >= 1 && n <= total ? { n, total } : null;
}

/** One bar on one day. `startsHere` and `endsHere` flatten the cell edge the bar runs past. */
export interface SpanSegment {
	id: string;
	type: SessionType;
	/** 0 is the upper bar, 1 the lower one; -1 a one-day holiday glyph. */
	lane: number;
	startsHere: boolean;
	endsHere: boolean;
	/** The holiday's kind, for a holiday bar. */
	kind?: HolidayKind;
}

/**
 * Bars for every day from the Monday of `from` to the Sunday of `to`, keyed by
 * `dateKey`. Each Monday-first week gets its own lanes: spans are placed by
 * start, longest first, into the first lane that is free for their whole run.
 */
export function spanSegments(sessions: SpanCandidate[], tz: string, from: Date, to: Date): Map<string, SpanSegment[]> {
	const spans: { id: string; type: SessionType; kind?: HolidayKind; span: SessionSpan }[] = [];
	const glyphs = new Map<string, SpanSegment[]>();
	for (const s of sessions) {
		const span = sessionSpan(s, tz);
		if (!span) continue;
		const kind = s.type === "HOLIDAY" ? holidayKind(s.title ?? "") : undefined;
		// A one-day holiday is a glyph on its day, not a bar: lane -1 keeps it out of the lanes.
		if (kind && isOneDay(span)) {
			const key = dateKey(span.first);
			glyphs.set(key, [...(glyphs.get(key) ?? []), { id: s.id, type: s.type, lane: -1, startsHere: true, endsHere: true, kind }]);
			continue;
		}
		spans.push({ id: s.id, type: s.type, kind, span });
	}
	const days = eachDayOfInterval({
		start: startOfWeek(from, { weekStartsOn: WEEK_STARTS_ON }),
		end: endOfWeek(to, { weekStartsOn: WEEK_STARTS_ON }),
	});
	const out = glyphs;
	for (let w = 0; w < days.length; w += 7) {
		const week = days.slice(w, w + 7);
		const rows = spans
			.filter(({ span }) => differenceInCalendarDays(span.first, week[6]) <= 0 && differenceInCalendarDays(span.last, week[0]) >= 0)
			.map((row) => ({
				...row,
				from: Math.max(0, differenceInCalendarDays(row.span.first, week[0])),
				to: Math.min(6, differenceInCalendarDays(row.span.last, week[0])),
			}))
			.sort((a, b) => a.from - b.from || b.to - a.to);
		// Last column each lane is taken through; -1 is free.
		const taken = Array.from({ length: SPAN_LANES }, () => -1);
		for (const row of rows) {
			const lane = taken.findIndex((end) => end < row.from);
			if (lane < 0) continue;
			taken[lane] = row.to;
			for (let col = row.from; col <= row.to; col++) {
				const key = dateKey(week[col]);
				const list = out.get(key) ?? [];
				list.push({
					id: row.id,
					type: row.type,
					lane,
					startsHere: differenceInCalendarDays(week[col], row.span.first) === 0,
					endsHere: differenceInCalendarDays(week[col], row.span.last) === 0,
					kind: row.kind,
				});
				out.set(key, list);
			}
		}
	}
	return out;
}

/** The sessions whose span covers `day`, with the day's place in the span and the span's last day. */
export function spanRowsOn<T extends SpanCandidate>(sessions: T[], tz: string, day: Date): { session: T; n: number; total: number; last: Date }[] {
	return sessions.flatMap((session) => {
		const span = sessionSpan(session, tz);
		if (!span) return [];
		const at = spanDay(span, day);
		return at ? [{ session, ...at, last: span.last }] : [];
	});
}

function isOneDay(span: SessionSpan): boolean {
	return span.first.getTime() === span.last.getTime();
}
