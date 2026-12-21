import type { Session } from "@/shared";

/** Lowercase with accents and đ folded, so "on" finds "Ôn" and "đọc" finds "doc". */
export const foldText = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "d").toLowerCase();

export type SearchKind = "study" | "lec" | "asg" | "exam" | "hol" | "task" | "dnd";

/** The disc on a result: study for a sitting of an exam's prep, else the type's kind. */
export function searchKind(session: Pick<Session, "type" | "prepForSessionId">): SearchKind {
	if (session.prepForSessionId) return "study";
	switch (session.type) {
		case "LECTURE":
			return "lec";
		case "ASSIGNMENT":
			return "asg";
		case "EXAM":
			return "exam";
		case "HOLIDAY":
			return "hol";
		case "DND":
			return "dnd";
		default:
			return "task";
	}
}

/** The recent queries with `query` first, the same query (accent and case blind) removed, at most `limit`. Blank is ignored. */
export function pushRecent(recent: string[], query: string, limit = 5): string[] {
	const q = query.trim();
	if (!q) return recent;
	const key = foldText(q);
	return [q, ...recent.filter((r) => foldText(r) !== key)].slice(0, limit);
}
