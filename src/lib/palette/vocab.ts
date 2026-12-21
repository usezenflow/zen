import type { SessionType } from "@/shared";

/** Default length in minutes when nothing was stated and the title has no history. */
export const DEFAULT_MINUTES: Record<SessionType, number> = {
	TASK: 90,
	ASSIGNMENT: 90,
	EXAM: 120,
	LECTURE: 90,
	DND: 60,
	HOLIDAY: 1440,
};
