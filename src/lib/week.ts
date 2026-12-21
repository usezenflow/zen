import {
	addDays,
	addMonths,
	addWeeks,
	differenceInCalendarDays,
	startOfMonth,
	startOfWeek,
} from "date-fns";

export const mondayOf = (d: Date) => startOfWeek(d, { weekStartsOn: 1 });

export type PageUnit = "week" | "month";

/** What a pager page is: where it starts and how pages step. */
export const UNIT = {
	week: { start: mondayOf, add: addWeeks },
	month: { start: startOfMonth, add: addMonths },
} as const;

/** The same weekday of `selected` in the week of `monday`. */
export const sameWeekday = (selected: Date, monday: Date) => addDays(monday, differenceInCalendarDays(selected, mondayOf(selected)));

export const clampDay = (d: Date, from: Date, to: Date) => (d < from ? from : d > to ? to : d);
