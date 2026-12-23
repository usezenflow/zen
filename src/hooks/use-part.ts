import { useCallback, useEffect, useRef, useState } from "react";
import { onQueue, type Part, type PartState, partStates, partTimes } from "@/zen/lib/sync";

/** A campus part's queue state and last fetch, following the queue; `onLand` runs when its job finishes. */
export function usePart(part: Part, onLand: () => void) {
	const [queue, setQueue] = useState<PartState>({ st: "" });
	const [at, setAt] = useState<number | null>(null);
	const was = useRef<PartState["st"]>("");
	const load = useCallback(async () => {
		const [states, times] = await Promise.all([partStates(), partTimes()]);
		const next = states[part];
		if (was.current === "run" && next.st !== "run") onLand();
		was.current = next.st;
		setQueue(next);
		setAt(times[part]);
	}, [part, onLand]);
	useEffect(() => {
		void load();
		return onQueue(() => void load());
	}, [load]);
	return { queue, at };
}
