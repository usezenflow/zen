import { isFlexible, type Session } from "@/shared";

export interface LoopPlan {
	at: Date;
	n: number;
	/** "9:00" and the first title. */
	time: string;
	first: string;
}

export interface ReminderPlan {
	at: Date;
	sessionId: string;
	title: string;
	/** Start clock, "9:00". */
	time: string;
}

export interface CheckInPlan {
	at: Date;
	/** Unchecked flexible sessions today. */
	n: number;
}

const MIN = 60_000;
const at = (day: Date, h: number, m = 0) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
const clamp = (d: Date, lo: Date, hi: Date) => new Date(Math.min(Math.max(d.getTime(), lo.getTime()), hi.getTime()));

const clock = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const startOf = (s: Session) => new Date(s.scheduledStartTime as string);
const endOf = (s: Session) => new Date(startOf(s).getTime() + s.durationMinutes * MIN);
/** Work that can carry a reminder or a check-in: not a protected block. */
const isWork = (s: Session) => !!s.scheduledStartTime && s.type !== "DND" && s.type !== "HOLIDAY";

/** The morning brief for one local day, soft defaults, no quiet hours. */
function planDay(sessions: Session[], day: Date): LoopPlan[] {
	const key = `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`;
	const today = sessions
		.filter((s) => s.scheduledStartTime && s.type !== "DND" && s.type !== "HOLIDAY")
		.map((s) => ({ s, start: new Date(s.scheduledStartTime as string) }))
		.filter(({ start }) => `${start.getFullYear()}-${start.getMonth()}-${start.getDate()}` === key)
		.sort((a, b) => a.start.getTime() - b.start.getTime());
	if (!today.length) return [];
	const first = today[0];
	return [
		{
			at: clamp(new Date(first.start.getTime() - 30 * MIN), at(day, 6, 30), at(day, 9)),
			n: today.length,
			time: clock(first.start),
			first: first.s.title,
		},
	];
}

/** Briefs still ahead of `now`, for today and tomorrow. */
export function planDailyLoop(sessions: Session[], now: Date): LoopPlan[] {
	const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
	return [...planDay(sessions, now), ...planDay(sessions, tomorrow)].filter((p) => p.at.getTime() > now.getTime());
}

/** Alarms still ahead, soonest first: a session's own minutes, else the default; 0 is none. */
export function planReminders(sessions: Session[], now: Date, defaultMinutes: number, limit = 40): ReminderPlan[] {
	return sessions
		.filter((s) => isWork(s) && !s.completedAt)
		.flatMap((s) => {
			const minutes = s.reminderMinutes.length ? s.reminderMinutes : [defaultMinutes];
			return minutes
				.filter((m) => m > 0)
				.map((m) => ({ at: new Date(startOf(s).getTime() - m * MIN), sessionId: s.id, title: s.title, time: clock(startOf(s)) }));
		})
		.filter((p) => p.at.getTime() > now.getTime())
		.sort((a, b) => a.at.getTime() - b.at.getTime())
		.slice(0, limit);
}

/** One evening check-in at max(21:00, last end today), when unchecked flexible work is planned today. */
export function planCheckIn(sessions: Session[], now: Date): CheckInPlan | null {
	const today = sessions.filter((s) => isWork(s) && dayKey(startOf(s)) === dayKey(now));
	const n = today.filter((s) => isFlexible(s) && !s.completedAt).length;
	if (!n) return null;
	const lastEnd = Math.max(...today.map((s) => endOf(s).getTime()));
	const when = new Date(Math.max(at(now, 21).getTime(), lastEnd));
	return when.getTime() > now.getTime() ? { at: when, n } : null;
}
