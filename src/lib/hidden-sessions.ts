import type { Session } from "@/shared";
import { useSyncExternalStore } from "react";

/** A session to hide by id. */
export type HideRule = { id: string };

const rules = new Set<HideRule>();
const listeners = new Set<() => void>();
let version = 0;

function emit() {
	version++;
	for (const l of listeners) l();
}

/** Hide sessions until the returned function is called (Undo, or a failed delete). */
export function hideSessions(rule: HideRule): () => void {
	rules.add(rule);
	emit();
	return () => {
		if (rules.delete(rule)) emit();
	};
}

export function filterHidden<T extends Pick<Session, "id">>(list: T[]): T[] {
	if (rules.size === 0) return list;
	const out = list.filter((s) => ![...rules].some((r) => r.id === s.id));
	return out.length === list.length ? list : out;
}

export function subscribeHidden(l: () => void): () => void {
	listeners.add(l);
	return () => {
		listeners.delete(l);
	};
}

export function hiddenVersion(): number {
	return version;
}

/** Re-renders when the hidden set changes; pass the result to memo deps that call `filterHidden`. */
export const useHidden = (): number => useSyncExternalStore(subscribeHidden, hiddenVersion, hiddenVersion);
