// Before an edit is saved: the fixed events (class, exam, busy time) it would land on.
import { isFlexible, type Session } from "@/shared";
import { isDueMark } from "@/lib/home/kind";

export interface Span {
	start: string;
	durationMinutes: number;
}

/** The fixed events of `sessions` that `spans` run into, earliest first. */
export function coveredBy(spans: Span[], sessions: Session[]): Session[] {
	const at = spans.map((s) => [Date.parse(s.start), Date.parse(s.start) + s.durationMinutes * 60_000]);
	return sessions
		.filter((s) => {
			if (!s.scheduledStartTime || isFlexible(s) || isDueMark(s) || s.type === "HOLIDAY") return false;
			const from = Date.parse(s.scheduledStartTime), to = from + s.durationMinutes * 60_000;
			return at.some(([a, b]) => a < to && from < b);
		})
		.sort((a, b) => Date.parse(a.scheduledStartTime!) - Date.parse(b.scheduledStartTime!));
}
