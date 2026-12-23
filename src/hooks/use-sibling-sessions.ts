import type { Session } from "@/shared";
import { addDays } from "date-fns";
import { useEffect, useState } from "react";
import { listSessionsSpan } from "@/api/tasks";
import { dateKey } from "@/lib/month-date-math";
import { getCachedDaySessions, latestOnly, setCachedDaySessions, subscribeToSessionMutations } from "@/lib/session-cache";

const KEY = "span:home";
const BEFORE = 60;
const AHEAD = 120;

/**
 * Sessions around today, so "Sitting 2/6" and the next exam count what is out of view too. Saved data shows
 * at once; the fetch starts once `ready` (the visible window has painted) and refreshes on every mutation.
 */
export function useSiblingSessions(today: Date, ready: boolean): Session[] {
	const [list, setList] = useState<Session[]>(() => getCachedDaySessions(KEY) ?? []);
	const day = dateKey(today);
	useEffect(() => {
		if (!ready) return;
		let alive = true;
		const load = latestOnly(() =>
			listSessionsSpan(addDays(today, -BEFORE), addDays(today, AHEAD))
				.then((l) => {
					if (!alive) return;
					setCachedDaySessions(KEY, l);
					setList(l);
				})
				.catch(() => {}),
		);
		load();
		const off = subscribeToSessionMutations(load);
		return () => {
			alive = false;
			off();
		};
		// `day` stands for `today`, a new Date each render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [day, ready]);
	return list;
}
