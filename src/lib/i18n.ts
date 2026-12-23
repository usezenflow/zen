import { zonedDate } from "@/core";
import { format as dateFormat, differenceInCalendarDays } from "date-fns";
import { enUS, vi } from "date-fns/locale";
import commonTranslations from "./i18n-common";
import englishTranslations from "./i18n-en";
import taskTranslations from "./i18n-task";
import { localizeValidation } from "./i18n-validation";
import vietnamese from "./i18n-vi";

export type Language = "en" | "vi";
let language: Language = "vi";
const translations: Record<string, string> = {
	...vietnamese,
	...taskTranslations,
	...commonTranslations,
};
const listeners = new Set<() => void>();
export function setLanguage(next: Language) {
	if (language === next) return;
	language = next;
	for (const listener of listeners) listener();
}
export function getLanguage() {
	return language;
}
export function subscribeLanguage(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}
export function locale() {
	return language === "vi" ? "vi-VN" : "en-US";
}
export function dateFnsLocale() {
	return language === "vi" ? vi : enUS;
}
export function t(key: string, values?: Record<string, string | number>): string {
	const translated =
		language === "vi"
			? (translations[key] ?? localizeValidation(key, language) ?? key)
			: ((values?.n === 1 || values?.count === 1 ? englishTranslations[`${key}#1`] : undefined) ?? englishTranslations[key] ?? key);
	return translated.replace(/\{(\w+)\}/g, (match, name: string) => (values?.[name] === undefined ? match : String(values[name])));
}
/** `key` in every language, so a name saved under one language still matches in another. */
export function allTranslations(key: string): string[] {
	const vi = translations[key] ?? localizeValidation(key, "vi") ?? key;
	return [...new Set([key, englishTranslations[key] ?? key, vi])];
}
/** Locale-sensitive display formatting; numeric API/cache dates keep their shape. */
export function format(date: Parameters<typeof dateFormat>[0], pattern: string, options?: Parameters<typeof dateFormat>[2]) {
	const displayPattern =
		language === "vi"
			? pattern
					.replace("'on'", "'ngày'")
					// A bare month header reads "tháng 10/2026" (`formatTitle` capitalises it).
					.replace(/^MMMM yyyy$/, "'tháng' M/yyyy")
					.replace(/h:mm a/g, "HH:mm")
					.replace(/h:mm/g, "HH:mm")
					.replace(/EEE d MMM/g, "EEE, d/M")
					.replace(/d MMM yyyy/g, "d/M/yyyy")
					.replace(/EEE MMM d/g, "EEE, d/M")
					.replace(/MMM d yyyy/g, "d/M/yyyy")
					.replace(/MMMM d/g, "d MMMM")
					.replace(/MMM d/g, "d/M")
			: // English reads 12-hour AM/PM; Vietnamese (above) 24-hour.
				pattern.replace(/HH:mm/g, "h:mm a");
	return dateFormat(date, displayPattern, {
		...options,
		locale: dateFnsLocale(),
	});
}

/** Short weekday that never wraps: T2 to T7 and CN in Vietnamese, Mon to Sun otherwise. */
export function weekdayShort(date: Date) {
	return language === "vi" ? ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][date.getDay()] : format(date, "EEE");
}

/** "T6 25/12". */
export const wdm = (d: Date) => `${weekdayShort(d)} ${d.getDate()}/${d.getMonth() + 1}`;

/** `format` for standalone labels (headers, titles): Vietnamese month/day names come back lowercase. */
export function formatTitle(...args: Parameters<typeof format>) {
	const text = format(...args);
	return text.charAt(0).toLocaleUpperCase(locale()) + text.slice(1);
}

/** Month header: "Tháng 11/2026" in Vietnamese, "Nov 2026" otherwise. */
export function monthLabel(date: Date, lang: Language) {
	return lang === "vi" ? `Tháng ${date.getMonth() + 1}/${date.getFullYear()}` : dateFormat(date, "MMM yyyy", { locale: enUS });
}

/** A deadline with its exact time, so 0:00 and 23:59 read differently. */
export function localizedDeadlineExact(deadline: string, tz: string, ref: Date): string {
	const due = zonedDate(deadline, tz);
	const days = differenceInCalendarDays(due, zonedDate(ref, tz));
	const day =
		days === 0 ? t("today") : days === 1 ? t("tomorrow") : format(due, due.getFullYear() === zonedDate(ref, tz).getFullYear() ? "EEE MMM d" : "MMM d yyyy");
	return `${day}, ${format(due, "HH:mm")}`;
}

export function localizedDeadlineShort(deadline: string, tz: string, ref: Date): string {
	const due = zonedDate(deadline, tz);
	const anchor = zonedDate(ref, tz);
	const days = differenceInCalendarDays(due, anchor);
	if (days === 0) return format(due, "h:mm a");
	if (days === 1) return t("tomorrow");
	return format(due, due.getFullYear() === anchor.getFullYear() ? "MMM d" : "MMM d yyyy");
}
