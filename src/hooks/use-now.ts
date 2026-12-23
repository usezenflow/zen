import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

/** How often the live clock ticks. Coarser than a minute would visibly lag
 * the now-line; finer buys nothing since the grid renders in minutes. */
const TICK_MS = 30_000;

/**
 * A `Date` that re-renders its consumers every {@link TICK_MS}, so anything
 * deriving from "now" (the day view's header clock and now-line) stays live
 * without the screen having to re-render for another reason. It stops while the
 * screen is hidden (tabs stay mounted) and catches up when it shows again.
 */
export function useNow(): Date {
	const [now, setNow] = useState(() => new Date());

	useFocusEffect(
		useCallback(() => {
			// The first focus follows the mount: the clock is already right, so no second render.
			setNow((n) => (Date.now() - n.getTime() < 1000 ? n : new Date()));
			const id = setInterval(() => setNow(new Date()), TICK_MS);
			return () => clearInterval(id);
		}, []),
	);

	return now;
}
