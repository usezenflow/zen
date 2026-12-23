import type { Session } from "@/shared";
import { isSameMonth } from "date-fns";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listSessions } from "@/api/tasks";
import { useConnectivity } from "@/lib/connectivity";
import { scheduleDailyLoop } from "@/lib/daily-loop";
import { format } from "@/lib/i18n";
import { addMonths, getMonthGridDays, sessionWindows } from "@/lib/month-date-math";
import { getCachedSavedAt, getCachedWindowSessions, latestOnly, setCachedDaySessions, subscribeToSessionMutations } from "@/lib/session-cache";

/** Least time the month skeleton stays up, so a fast load never flashes it. */
const SKELETON_MS = 200;

/** Notification rewrites, one after another: two at once could bring back the reminder of a task just deleted. */
let loop: Promise<unknown> = Promise.resolve();

/** Saved sessions for a month's grid, or undefined when this month was never saved (error, not empty). */
function savedGrid(monthDate: Date, from: Date, to: Date, tz: string): Session[] | undefined {
	const saved = getCachedSavedAt(`month:${format(monthDate, "yyyy-MM")}`) !== undefined;
	return saved ? getCachedWindowSessions(from, to, tz) : undefined;
}

export interface CalendarSessions {
	/** Sessions in the window, or null when nothing is saved and the load failed or is pending. */
	sessions: Session[] | null;
	/** True while the skeleton shows. */
	busy: boolean;
	/** The last load failed and nothing is saved to show. */
	failed: boolean;
	/** Cache key of the shown month. */
	monthKey: string;
	/** Fetches again now. */
	reload: () => void;
	startSkeleton: () => void;
	/** Ends the skeleton no sooner than SKELETON_MS after it started. */
	endSkeleton: () => void;
}

/**
 * Loads the sessions of the shown window: saved data at once, a skeleton only for an unsaved month, a
 * quiet refresh, and a retry every 15 s after a failed load.
 */
export function useCalendarSessions({
	monthDate,
	from,
	to,
	today,
	tz,
	offline,
}: {
	monthDate: Date;
	from: Date;
	to: Date;
	today: Date;
	tz: string;
	offline: boolean;
}): CalendarSessions {
	// Sessions are tagged with their month, so a month swap never shows the previous month's rows.
	const [data, setData] = useState<{ key: string; list: Session[] | null }>(() => {
		const grid = getMonthGridDays(monthDate);
		return { key: `month:${format(monthDate, "yyyy-MM")}`, list: savedGrid(monthDate, grid[0], grid[grid.length - 1], tz) ?? null };
	});
	const [failed, setFailed] = useState(false);
	const [loading, setLoading] = useState(data.list === null);
	const loadedRef = useRef<string | null>(null);
	/** The last fetch failed: the next success is a recovery and shows the skeleton. */
	const downBeforeRef = useRef(false);
	const skeletonRef = useRef({ on: loading, at: Date.now(), hold: undefined as ReturnType<typeof setTimeout> | undefined });
	const startSkeleton = useCallback(() => {
		const k = skeletonRef.current;
		clearTimeout(k.hold);
		if (k.on) return;
		k.on = true;
		k.at = Date.now();
		setLoading(true);
	}, []);
	// Ends no sooner than SKELETON_MS after it started, so a fast load never flashes it.
	const endSkeleton = useCallback(() => {
		const k = skeletonRef.current;
		if (!k.on) return;
		clearTimeout(k.hold);
		k.hold = setTimeout(
			() => {
				k.on = false;
				setLoading(false);
			},
			Math.max(0, SKELETON_MS - (Date.now() - k.at)),
		);
	}, []);
	useEffect(() => () => clearTimeout(skeletonRef.current.hold), []);
	const [retry, setRetry] = useState(0);

	const monthKey = `month:${format(monthDate, "yyyy-MM")}`;
	const sessions = useMemo(
		() => (data.key === monthKey ? data.list : (savedGrid(monthDate, from, to, tz) ?? null)),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[data, monthKey],
	);
	// Saved data shows at once; with none, the skeleton shows from the first frame.
	const busy = loading || (sessions === null && data.key !== monthKey);

	const prevMonthDate = useMemo(() => addMonths(monthDate, -1), [monthDate]);
	const nextMonthDate = useMemo(() => addMonths(monthDate, 1), [monthDate]);

	useEffect(() => {
		let alive = true;
		const cached = savedGrid(monthDate, from, to, tz);
		// A saved month shows at once and refreshes quietly; an unsaved one shows the skeleton.
		if (loadedRef.current !== monthKey) {
			// Forget the last month, so going back to it before this one loads ends the skeleton.
			loadedRef.current = null;
			if (cached) endSkeleton();
			else startSkeleton();
		}
		const settle = () => {
			loadedRef.current = monthKey;
			endSkeleton();
		};
		const load = latestOnly(() => {
			if (!alive) return Promise.resolve();
			return Promise.all(sessionWindows(from, to).map(([a, b]) => listSessions(a, b)))
				.then((parts) => {
					if (!alive) return;
					// Unscheduled tasks match every window, so dedupe by id.
					const byId = new Map<string, Session>();
					for (const part of parts) for (const s of part.sessions) byId.set(s.id, s);
					const list = [...byId.values()];
					setCachedDaySessions(monthKey, list);
					useConnectivity.getState().setStale(monthKey, false);
					setData({ key: monthKey, list });
					if (isSameMonth(monthDate, today)) loop = loop.then(() => scheduleDailyLoop(list, new Date(), to)).catch(() => {});
					setFailed(false);
					// Back online: a brief skeleton marks the refresh instead of a silent swap.
					if (downBeforeRef.current) startSkeleton();
					downBeforeRef.current = false;
					settle();

					// Prefetch adjacent months in background so swipe has zero latency.
					for (const m of [prevMonthDate, nextMonthDate]) {
						const k = `month:${format(m, "yyyy-MM")}`;
						if (getCachedSavedAt(k) === undefined) {
							const g = getMonthGridDays(m);
							Promise.all(sessionWindows(g[0], g[g.length - 1]).map(([a, b]) => listSessions(a, b)))
								.then((adjacentParts) => {
									if (!alive) return;
									const adjacentById = new Map<string, Session>();
									for (const part of adjacentParts) for (const s of part.sessions) adjacentById.set(s.id, s);
									setCachedDaySessions(k, [...adjacentById.values()]);
								})
								.catch(() => {});
						}
					}
				})
				.catch(() => {
					if (!alive) return;
					// Keep the saved month on screen and flag it; with nothing saved, show the error.
					const saved = savedGrid(monthDate, from, to, tz);
					useConnectivity.getState().setStale(monthKey, true);
					setData({ key: monthKey, list: saved ?? null });
					setFailed(!saved);
					downBeforeRef.current = true;
					settle();
				});
		});
		load();
		const off = subscribeToSessionMutations(load);
		return () => {
			alive = false;
			off();
		};
	}, [from, to, monthDate, monthKey, prevMonthDate, nextMonthDate, retry, startSkeleton, endSkeleton]);

	// Back online: refetch now behind the skeleton, without waiting for the poll.
	const wasOffline = useRef(offline);
	useEffect(() => {
		if (wasOffline.current && !offline) {
			startSkeleton();
			setRetry((n) => n + 1);
		}
		wasOffline.current = offline;
	}, [offline, startSkeleton]);

	// Failed: retry every 15 s, so the screen recovers without a tap. No network alone is no reason: the data is on the phone.
	const stale = useConnectivity((s) => s.staleKeys.has(monthKey));
	useEffect(() => {
		if (!failed && !stale) return;
		const id = setInterval(() => setRetry((n) => n + 1), 15_000);
		return () => clearInterval(id);
	}, [failed, stale]);

	return { sessions, busy, failed, monthKey, reload: () => setRetry((n) => n + 1), startSkeleton, endSkeleton };
}
