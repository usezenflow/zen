import type { Session } from "@/shared";

const PREFIX = "due:";
const byStart = (a: Session, b: Session) => Date.parse(a.scheduledStartTime ?? "") - Date.parse(b.scheduledStartTime ?? "");

/** A due row is drawn from a deadline and never stored. */
export const isDueRow = (s: Pick<Session, "id">): boolean => s.id.startsWith(PREFIX);

/**
 * One read-only row per assignment plan at its exact deadline, zero long, titled by the last sitting.
 * It is done when every sitting is. Display only: like the built-in holidays, it never reaches the API.
 */
export function dueRows(sessions: Session[]): Session[] {
	const groups = new Map<string, Session[]>();
	for (const s of sessions) {
		if (s.type !== "ASSIGNMENT" || !s.deadline) continue;
		const key = s.planGroupId ?? s.id;
		groups.set(key, [...(groups.get(key) ?? []), s]);
	}
	return [...groups].map(([key, list]) => {
		const last = [...list].sort(byStart).at(-1) as Session;
		const done = list.every((s) => s.completedAt);
		return {
			...last,
			id: PREFIX + key,
			scheduledStartTime: last.deadline,
			durationMinutes: 0,
			planGroupId: null,
			seriesId: null,
			completedAt: done ? last.completedAt : null,
		};
	});
}

/** The sitting a tap on a due row opens: the plan's first unfinished one, else its last. */
export function dueSitting(due: Session, sessions: Session[]): Session | undefined {
	const list = sessions.filter((s) => s.type === "ASSIGNMENT" && PREFIX + (s.planGroupId ?? s.id) === due.id).sort(byStart);
	return list.find((s) => !s.completedAt) ?? list.at(-1);
}

/** `items` with the due rows added, in start order. */
export function withDueRows(items: Session[], dues: Session[] = []): Session[] {
	return dues.length ? [...items, ...dues].sort(byStart) : items;
}
