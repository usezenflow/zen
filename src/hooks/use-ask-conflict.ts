import { zonedNow } from "@/core";
import { addDays, format } from "date-fns";
import { useRouter } from "expo-router";
import { getSessionDetails, listSessionsSpan } from "@/api/tasks";
import { useToast } from "@/components/ui/toast";
import { useEditSave } from "@/hooks/use-session-edit";
import { type Choice, conflictOf } from "@/lib/home/edit";
import { moveTimes, placeIso, rowsOf } from "@/lib/home/edit-rows";
import { t } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";

const ASK_MS = 10_000;

/**
 * After a save outside the sheet: asks about the first of `ids` that overlaps, in a toast. False when none does.
 * The button settles it with the first way out that is not "keep", else "View" opens the sheet; the text opens it too.
 */
export function useAskConflict(): (ids: string[]) => Promise<boolean> {
	const { toast } = useToast();
	const router = useRouter();
	const save = useEditSave();
	const tz = usePreferences().prefs.timezone;
	return async (ids) => {
		try {
			const picked = await Promise.all(ids.map((id) => getSessionDetails(id)));
			const wall = zonedNow(tz);
			const today = format(wall, "yyyy-MM-dd");
			const last = picked.reduce((m, s) => Math.max(m, Date.parse(s.scheduledStartTime ?? "") || 0), wall.getTime());
			const all = await listSessionsSpan(wall, addDays(new Date(last), 14));
			const byId = new Map([...all, ...picked].map((s) => [s.id, s]));
			const rows = rowsOf([...byId.values()], tz);
			for (const id of ids) {
				const self = rows.find((r) => r.id === id);
				if (!self) continue;
				const c = conflictOf(self, (d) => rows.filter((r) => r.date === d), { today, now: wall.getHours() * 60 + wall.getMinutes() });
				if (!c) continue;
				const first: Choice | undefined = c.choices.find((x) => x.act !== "keep");
				const open = () => router.navigate({ pathname: "/(app)", params: { date: self.date, edit: id } } as never);
				toast({
					title: c.line,
					duration: ASK_MS,
					ask: {
						label: first?.label ?? t("View"),
						look: first?.act ?? "keep",
						onOpen: open,
						onPress: () => {
							if (!first) return open();
							const m = first.moves;
							void save(
								m.map((x) => ({
									id: x.id,
									now: { scheduledStartTime: placeIso(x.to, tz) },
									was: { scheduledStartTime: byId.get(x.id)?.scheduledStartTime ?? placeIso(x.from, tz) },
								})),
								m.length > 1 ? { title: t("Moved {count} tasks", { count: m.length }) } : { title: m[0].title, times: moveTimes(m[0], today) },
							);
						},
					},
				});
				return true;
			}
		} catch {
			// The save already succeeded; a failed look-up is no news.
		}
		return false;
	};
}
