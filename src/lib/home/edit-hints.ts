import { t } from "@/lib/i18n";

/** Examples the item sheet's line understands, fitted to the row: a deadline only where it has none, a cut only while more than one sitting is left. */
export function editHints(o: { series: boolean; prep: boolean; place: boolean; upcoming: number; deadline: boolean; addable?: boolean }): string[] {
	return [
		t("between Tue and Sat next week"),
		t("Thu 19:00-21:00"),
		o.addable ? t("add 1 session tonight") : "",
		t("weekend afternoon"),
		t("only 120 min"),
		t("evening Wed or Thu"),
		o.series && o.upcoming > 1 ? t("cut {count} sessions", { count: Math.min(2, o.upcoming - 1) }) : "",
		o.series ? t("for 2 weeks") : "",
		t("tomorrow 8:00-9:30"),
		t("-30 min"),
		t("Saturday morning"),
		!o.deadline && !o.prep ? t("due Friday") : "",
		t("early next week"),
		o.series ? t("add 2 sessions") : "",
		"20:00",
		"-> 21:30",
	].filter(Boolean);
}
