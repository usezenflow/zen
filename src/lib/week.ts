import {
	addDays,
	addMonths,
	addWeeks,
	differenceInCalendarDays,
	differenceInCalendarMonths,
	differenceInCalendarWeeks,
	startOfMonth,
	startOfWeek,
} from "date-fns";

export const mondayOf = (d: Date) => startOfWeek(d, { weekStartsOn: 1 });

export type PageUnit = "week" | "month";

/** What a pager page is: where it starts, how pages step and count, and how far back and forward a default span reaches. */
export const UNIT = {
	week: { start: mondayOf, add: addWeeks, diff: (a: Date, b: Date) => differenceInCalendarWeeks(a, b, { weekStartsOn: 1 }), reach: 52 },
	month: { start: startOfMonth, add: addMonths, diff: differenceInCalendarMonths, reach: 12 },
} as const;

/** The pages a pager spans: from `first` (or a year before `at`) to `last` (or a year after). */
export function pageSpan(unit: PageUnit, at: Date, first?: Date, last?: Date) {
	const u = UNIT[unit];
	const base = u.start(first ?? u.add(at, -u.reach));
	return { base, count: Math.max(1, u.diff(u.start(last ?? u.add(at, u.reach)), base) + 1) };
}

/** Index of a page in a span, kept inside it. */
export const pageIndex = (unit: PageUnit, base: Date, count: number, at: Date) => Math.min(count - 1, Math.max(0, UNIT[unit].diff(at, base)));

/** The same weekday of `selected` in the week of `monday`. */
export const sameWeekday = (selected: Date, monday: Date) => addDays(monday, differenceInCalendarDays(selected, mondayOf(selected)));

export const clampDay = (d: Date, from: Date, to: Date) => (d < from ? from : d > to ? to : d);
