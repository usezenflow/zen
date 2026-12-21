import type { Session } from "@/shared";
import { subjectsOf } from "@/lib/palette/subjects";

/** Words the recogniser should favour: the reader's cue words. */
export const SPEECH_CUES = ["tiết", "phòng", "nộp", "deadline", "hạn chót", "thi", "giữa kỳ", "cuối kỳ"];

/** Recogniser hints: the cue words, then the course names of the timetable, without repeats. */
export function speechHints(sessions: Session[], now: Date): string[] {
	const courses = subjectsOf(sessions, now).map((subject) => subject.name);
	return [...new Set([...SPEECH_CUES, ...courses])];
}
