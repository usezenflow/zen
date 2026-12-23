import { useRef, useState } from "react";

/**
 * A control that shows the new value at the tap and saves behind it. Saves run one at a time, in tap order;
 * once the last one settles the control shows `actual` again, which is the old value when the save failed.
 */
export function useWanted<T>(actual: T) {
	const [wanted, setWanted] = useState<{ value: T } | null>(null);
	const last = useRef<{ value: T } | null>(null);
	const queue = useRef<Promise<unknown>>(Promise.resolve());
	const want = (value: T, save: () => Promise<unknown>) => {
		const mine = { value };
		last.current = mine;
		setWanted(mine);
		const settle = () => {
			if (last.current === mine) setWanted(null);
		};
		queue.current = queue.current.then(save).then(settle, settle);
	};
	return [wanted ? wanted.value : actual, want] as const;
}
