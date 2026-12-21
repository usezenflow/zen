/** Tips shown during full-screen loads. Every text needs a VI entry in `i18n-vi.ts`. */
export const HINTS = [
	{ id: "swipe-month", text: "Swipe sideways to change month." },
	{ id: "swipe-delete", text: "Swipe an item left to delete it." },
	{ id: "say-it", text: "Say or type many tasks at once." },
	{ id: "photo", text: "Snap a notice to add exams." },
	{ id: "edit-line", text: "Say the change, like tomorrow morning." },
	{ id: "sittings", text: "Long tasks split into sessions." },
	{ id: "school-wins", text: "Your calendar follows school changes." },
	{ id: "offline", text: "Your week still opens offline." },
] as const;

export type Hint = (typeof HINTS)[number];

/**
 * Picks a random tip not in `seen`. When every tip has been seen the pool
 * starts over, so the list cycles.
 */
export function nextHint(seen: readonly string[], rand: () => number = Math.random): { hint: Hint; seen: string[] } {
	const unseen = HINTS.filter((h) => !seen.includes(h.id));
	const pool: readonly Hint[] = unseen.length > 0 ? unseen : HINTS;
	const hint = pool[Math.floor(rand() * pool.length)];
	return { hint, seen: unseen.length > 0 ? [...seen, hint.id] : [hint.id] };
}
