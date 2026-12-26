import { zonedNow, zonedWallClockToUtc } from "@/core";
import type { ReaderItem, Session, UpdateSessionInput } from "@/shared";
import { addDays, addMinutes, startOfDay } from "date-fns";
import type { ComponentProps } from "react";
import { useEffect, useState } from "react";
import { listSessionsSpan, updateSession } from "@/api/tasks";
import type { ClashPick, ClashSheet } from "@/components/capture/clash-sheet";
import { useToast } from "@/components/ui/toast";
import type { Kind } from "@/components/ui/type-badge";
import type { Landing } from "@/hooks/use-capture-submit";
import { understoodOfItem } from "@/lib/extract/adapt";
import { deadlineOf, fixedStartOf } from "@/lib/extract/placement";
import { type Clash, clashOf, NEW_ID } from "@/lib/home/clash";
import { clock, minsText } from "@/lib/home/edit";
import { rowsOf } from "@/lib/home/edit-rows";
import { kindOf } from "@/lib/home/kind";
import { t } from "@/lib/i18n";
import { DEFAULT_MINUTES } from "@/lib/palette/vocab";
import { showErrorToast } from "@/lib/task-toasts";

export type Sheet = Omit<ComponentProps<typeof ClashSheet>, "onPick" | "onClose">;
export interface Found {
	clash: Clash;
	sheet: Sheet;
}

const span = ([a, b]: [number, number]) => t("{from} to {to}", { from: clock(a), to: clock(b) });

/** Today's sessions, loaded while the confirm screen is open, to spot an urgent clash and to settle the pick. */
export function useClash(tz: string, open: boolean) {
	const { toast } = useToast();
	const [sessions, setSessions] = useState<Session[]>([]);
	const [ready, setReady] = useState(false);
	const today = () => startOfDay(zonedNow(tz));

	useEffect(() => {
		setReady(false);
		if (!open) return;
		let alive = true;
		const day = today();
		listSessionsSpan(zonedWallClockToUtc(day, tz), zonedWallClockToUtc(addDays(day, 1), tz))
			.catch(() => [])
			.then((list) => {
				if (!alive) return; // closed or reopened since: only the latest load answers
				setSessions(list);
				setReady(true);
			});
		return () => {
			alive = false;
		};
	}, [open, tz]);

	/** The clash `item` makes, with the sheet's props; null when it fits. */
	const find = (item: ReaderItem, slotCount: number, kind: Kind): Found | null => {
		const wall = zonedNow(tz);
		const now = wall.getHours() * 60 + wall.getMinutes();
		const u = understoodOfItem(item, tz);
		const len = u.minutes ?? DEFAULT_MINUTES[item.type];
		const inDay = (d?: Date): d is Date => !!d && +startOfDay(d) === +today();
		const mins = (d: Date) => d.getHours() * 60 + d.getMinutes();
		const start = fixedStartOf(u);
		const due = start ? undefined : deadlineOf(u, wall);
		if (u.rrule || u.prep || !(start ? inDay(start) : inDay(due))) return null;
		const clash = clashOf(
			{ title: item.title, len, ...(start ? { at: [mins(start), mins(start) + len] as [number, number] } : { due: mins(due!) }) },
			slotCount,
			rowsOf(sessions, tz),
			now,
		);
		if (!clash) return null;
		const byId = new Map(sessions.map((s) => [s.id, s]));
		const title = (id: string) => (id === NEW_ID ? item.title : (byId.get(id)?.title ?? ""));
		const late = clash.tasks.find((x) => x.id === clash.out.late.id)!;
		return {
			clash,
			sheet: {
				tasks: clash.tasks.map((x, i) => ({
					id: x.id,
					title: title(x.id),
					kind: x.isNew ? kind : kindOf(byId.get(x.id)!),
					right: x.at ? span(x.at) : clash.out.cut ? span(clash.out.cut[i]) : t("Due {when}", { when: clock(x.due) }),
				})),
				out: clash.out,
				fixed: clash.fixed,
				lateTitle: title(late.id),
				lateBy: minsText(clash.out.late.end - late.due),
			},
		};
	};

	/** Moves the other tasks to the pick's spans, then calls `place` for the new item. A failed move, or `live` turning false while they move, puts the done ones back and places nothing. */
	const apply = async (found: Found, pick: ClashPick, live: () => boolean, place: (landing: Landing) => void) => {
		const { tasks, out } = found.clash;
		const spans = out.plans[pick];
		if (!spans) return;
		const iso = (m: number) => zonedWallClockToUtc(addMinutes(today(), m), tz).toISOString();
		const done: { id: string; was: UpdateSessionInput }[] = [];
		const undo = () => Promise.all(done.map((d) => updateSession(d.id, d.was)));
		try {
			for (const [i, x] of tasks.entries()) {
				if (!live()) break;
				const s = sessions.find((y) => y.id === x.id);
				const [a, b] = spans[i];
				if (!s || (Date.parse(iso(a)) === Date.parse(s.scheduledStartTime ?? "") && b - a === s.durationMinutes)) continue;
				await updateSession(s.id, { scheduledStartTime: iso(a), durationMinutes: b - a });
				done.push({ id: s.id, was: { scheduledStartTime: s.scheduledStartTime!, durationMinutes: s.durationMinutes } });
			}
		} catch (error) {
			await undo().catch(() => {});
			showErrorToast(toast, error, "Couldn't save");
			return;
		}
		if (!live()) return void (await undo().catch((error) => showErrorToast(toast, error, "Couldn't save")));
		const i = tasks.findIndex((x) => x.isNew);
		const mine = tasks[i].at ? {} : { start: new Date(iso(spans[i][0])), minutes: spans[i][1] - spans[i][0] };
		place({ ...mine, undo });
	};

	return { find, apply, ready };
}
