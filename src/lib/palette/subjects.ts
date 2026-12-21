import { isFlexible, type Session, type SessionType } from "@/shared";
import { fold, near } from "./normalize";

/** Session types a prep task can be linked to. */
const PREP_TYPES: readonly SessionType[] = ["LECTURE", "EXAM", "ASSIGNMENT"];

/** A course: its lectures, exams and assignments, all of them (not only the upcoming ones). */
export interface Subject {
	key: string;
	name: string;
	sessions: Session[];
}

/** What a prep task is linked to. */
export interface PrepLink {
	sessionId: string;
	startsAt: Date;
	kind: SessionType;
	subject: string;
}

const startOf = (s: Session) => Date.parse(s.scheduledStartTime ?? "");
const norm = (s: string) => fold(s).text.trim().replace(/\s+/g, " ");

/**
 * Groups prep-type sessions by course (`courseKey`, else the folded title). Flexible work is left out: its start
 * is the placed slot, not the due date. Subjects with no upcoming session are left out. The name is the lecture's
 * title, else the earliest session's.
 */
export function subjectsOf(sessions: Session[], now: Date): Subject[] {
	const groups = new Map<string, Session[]>();
	for (const s of sessions) {
		if (!PREP_TYPES.includes(s.type) || isFlexible(s) || !Number.isFinite(startOf(s))) continue;
		const key = s.courseKey ?? `title:${norm(s.title)}`;
		groups.set(key, [...(groups.get(key) ?? []), s]);
	}
	const out: Subject[] = [];
	for (const [key, list] of groups) {
		const sorted = [...list].sort((a, b) => startOf(a) - startOf(b));
		const subject = {
			key,
			name: (sorted.find((s) => s.type === "LECTURE") ?? sorted[0]).title,
			sessions: sorted,
		};
		if (nextOf(subject, now)) out.push(subject);
	}
	return out;
}

/** The earliest session that has not started yet; ties go to the lower id. */
export function nextOf(subject: Subject, now: Date): Session | undefined {
	let best: Session | undefined;
	for (const s of subject.sessions) {
		const at = startOf(s);
		if (!Number.isFinite(at) || at <= now.getTime()) continue;
		if (!best || at < startOf(best) || (at === startOf(best) && s.id < best.id)) best = s;
	}
	return best;
}

/** How well `query` names `name`: 4 exact, 3 prefix, 2 word prefix, 1 one typo (4+ letters), else 0. */
export function matchScore(query: string, name: string): number {
	const q = norm(query);
	const n = norm(name);
	if (!q) return 0;
	if (n === q) return 4;
	if (n.startsWith(q)) return 3;
	if (` ${n}`.includes(` ${q}`)) return 2;
	if (q.length >= 4 && (near(q, n) || n.split(" ").some((w) => near(q, w)))) return 1;
	return 0;
}

/** Subjects the query names, best first (score, then name). Empty when none does. */
export function matchSubjects(query: string, subjects: Subject[]): Subject[] {
	return subjects
		.map((subject) => ({ subject, score: matchScore(query, subject.name) }))
		.filter((m) => m.score > 0)
		.sort((a, b) => b.score - a.score || a.subject.name.localeCompare(b.subject.name))
		.map((m) => m.subject);
}

/** Every upcoming session of the matched subjects, earliest first: the picker's rows. */
export function optionsOf(matches: Subject[], now: Date): { subject: Subject; session: Session }[] {
	return matches
		.flatMap((subject) =>
			subject.sessions.flatMap((session) => (Number.isFinite(startOf(session)) && startOf(session) > now.getTime() ? [{ subject, session }] : [])),
		)
		.sort((a, b) => startOf(a.session) - startOf(b.session));
}

/** The link a session gives a prep task. */
export function prepLinkOf(subject: Subject, session: Session): PrepLink {
	return {
		sessionId: session.id,
		startsAt: new Date(startOf(session)),
		kind: session.type,
		subject: subject.name,
	};
}

/** The link for a query: its best subject's next session. Null when no subject matches or it has none left. */
export function linkFor(query: string, subjects: Subject[], now: Date): PrepLink | null {
	for (const subject of matchSubjects(query, subjects)) {
		const session = nextOf(subject, now);
		if (session) return prepLinkOf(subject, session);
	}
	return null;
}
