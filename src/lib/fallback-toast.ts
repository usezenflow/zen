import type { Clock, SessionWindow } from "@/shared";
import { format, t, weekdayShort } from "@/lib/i18n";
import { partNamesOf, partsOf } from "@/lib/session-sheet";

/** A placed task the placer moved off its asked hours (`outside`) or before its not-before (`early`). */
export interface Fallback {
	outside?: boolean;
	early?: boolean;
	windows?: SessionWindow[] | null;
	clocks?: Clock[] | null;
	notBefore?: string | null;
	/** Wall-clock start it landed on. */
	start: Date | null;
}

const dayText = (d: Date) => `${weekdayShort(d)} ${format(d, "d/M")}`;

/** The toast text that says what gave way, or null when nothing did. */
export function fallbackText(items: Fallback[]): { title: string; description: string } | null {
	const hit = items.filter((i) => i.outside || i.early);
	if (!hit.length) return null;
	if (hit.length > 1) return { title: t("{n} tasks at other times", { n: hit.length }), description: t("Check the times?") };
	const [one] = hit;
	const hours = one.clocks?.length ? one.clocks.map((c) => `${c.from}–${c.to}`).join(", ") : null;
	const title = one.outside
		? hours
			? t("Placed outside {hours}", { hours })
			: t("Placed outside the {part}", { part: partNamesOf(partsOf(one.windows)) })
		: t("Placed before {day}", { day: one.notBefore ? dayText(new Date(one.notBefore)) : "" });
	return { title, description: t("Keep {when}?", { when: one.start ? `${weekdayShort(one.start)} ${format(one.start, "H:mm")}` : "" }) };
}
