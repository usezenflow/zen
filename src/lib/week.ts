import {
	addDays,
	addMonths,
	addWeeks,
	differenceInCalendarDays,
	startOfDay,
	startOfMonth,
	startOfWeek,
} from "date-fns";

export const mondayOf = (d: Date) => startOfWeek(d, { weekStartsOn: 1 });

export type PageUnit = "week" | "month" | "day" | "monthDay";

/** What a pager page is: where it starts, how pages step, and for a day the page of the header above it. */
export const UNIT = {
	week: { start: mondayOf, add: addWeeks, header: null },
	month: { start: startOfMonth, add: addMonths, header: null },
	day: { start: startOfDay, add: addDays, header: mondayOf },
	/** A day under the month grid. */
	monthDay: { start: startOfDay, add: addDays, header: startOfMonth },
} as const;

/** The same weekday of `selected` in the week of `monday`. */
export const sameWeekday = (selected: Date, monday: Date) => addDays(monday, differenceInCalendarDays(selected, mondayOf(selected)));

export const clampDay = (d: Date, from: Date, to: Date) => (d < from ? from : d > to ? to : d);
