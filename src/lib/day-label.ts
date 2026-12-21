import { addDays, isSameDay, startOfDay } from "date-fns";
import { format, t, weekdayShort } from "@/lib/i18n";

/** "Today", "Tomorrow", or the weekday and day and month. */
export const dayLabel = (d: Date, now: Date) =>
	isSameDay(d, now) ? t("Today") : isSameDay(d, addDays(startOfDay(now), 1)) ? t("Tomorrow") : `${weekdayShort(d)}, ${format(d, "d/M")}`;

export const hm = (d: Date) => format(d, "HH:mm");
