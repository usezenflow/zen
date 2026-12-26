import { zonedDate, zonedWallClockToUtc } from "@/core";
import type { Clock, EditFields, Session, UpdateSessionInput } from "@/shared";
import { roundDuration } from "@/shared";
import { addDays, format } from "date-fns";
import { clockFor, dayFor, endAt, titled } from "@/lib/home/edit";

const MAX_DAYS = 60;
const dayKey = (d: Date) => format(d, "yyyy-MM-dd");
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
/** A wall-clock Date on local day `YYYY-MM-DD` at `minutes` past midnight. */
const atDay = (day: string, minutes: number) => {
	const [y, m, d] = day.split("-").map(Number);
	return new Date(y, m - 1, d, 0, minutes);
};
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/**
 * The patch the server previews and saves for what an edit line says about `s`. Starts and deadlines go
 * through `zonedWallClockToUtc`. A length is kept exact, at least 1 minute.
 * A move to a clock or by a shift sends a start; days, windows and clocks on a row with a deadline are left
 * to the server's placer; on a row with none they become a start: `dayFor` the day, `clockFor` the clock.
 * Any row, synced or not, takes a length, deadline, title, note, place and reminders. A note or place of "" clears it.
 * `latest` and `anchor` have no field to carry them.
 */
export function editPatch(f: EditFields, s: Session, tz: string): UpdateSessionInput {
	const patch: UpdateSessionInput = {};
	const start = s.scheduledStartTime ? zonedDate(s.scheduledStartTime, tz) : null;
	const iso = (wall: Date) => zonedWallClockToUtc(wall, tz).toISOString();

	const len = f.len !== undefined ? f.len : f.by !== undefined ? s.durationMinutes + f.by : undefined;
	if (len !== undefined) patch.durationMinutes = roundDuration(len);
	if (f.deadline === "") patch.deadline = null;
	else if (f.deadline) {
		const [day, time] = f.deadline.split(" ");
		patch.deadline = iso(atDay(day, Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))));
	} else if (f.deadlineDays !== undefined && s.deadline) {
		const due = zonedDate(s.deadline, tz);
		patch.deadline = iso(atDay(dayKey(addDays(due, f.deadlineDays)), minutesOf(due)));
	}
	if (f.title !== undefined) patch.title = titled(f.title);
	if (f.note !== undefined) patch.note = f.note || null;
	if (f.location !== undefined) patch.location = f.location || null;
	if (f.reminders !== undefined) patch.reminderMinutes = f.reminders;

	const first = dayFor(f);
	const ends = f.end === undefined ? undefined : endAt({ ...f, end: f.end }, start ? minutesOf(start) : undefined, patch.durationMinutes ?? s.durationMinutes);
	if (ends && ends.len !== s.durationMinutes) patch.durationMinutes = roundDuration(ends.len);
	// The start is sent even when it stays: with a length alone the server may place the row again.
	const time = ends?.time ?? f.time;
	if (time !== undefined) {
		const day = first ?? (start ? dayKey(start) : undefined);
		if (day) patch.scheduledStartTime = iso(atDay(day, time));
	} else if (f.shift && start) {
		const { minutes = 0, days = 0 } = f.shift;
		// "mai, muộn hơn 30 phút": from the day said
		const from = first ? atDay(first, 0) : start;
		const moved = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days, 0, minutesOf(start) + minutes);
		patch.scheduledStartTime = iso(moved);
	} else if (first || f.windows || f.after !== undefined || f.before !== undefined) {
		if (patch.deadline !== null && (s.deadline || patch.deadline)) {
			if (f.range) {
				const from = atDay(f.range.from, 0);
				const to = atDay(f.range.to ?? f.range.from, 0);
				const n = Math.min(MAX_DAYS, Math.max(1, Math.round((to.getTime() - from.getTime()) / 864e5) + 1));
				patch.days = Array.from({ length: n }, (_, i) => dayKey(addDays(from, i)));
			} else if (f.days) patch.days = f.days;
			if (f.windows) patch.windows = f.windows;
			if (f.after !== undefined || f.before !== undefined) {
				const clocks: Clock[] = [{ from: hhmm(f.after ?? 0), to: hhmm(Math.min(f.before ?? 1439, 1439)) }];
				patch.clocks = clocks;
			}
		} else {
			const day = dayFor(f, start ? dayKey(start) : undefined) ?? (start ? dayKey(start) : undefined);
			if (day) patch.scheduledStartTime = iso(atDay(day, clockFor(f, start ? minutesOf(start) : 9 * 60, patch.durationMinutes ?? s.durationMinutes)));
		}
	}
	return patch;
}

/** The fields of `patch` as `s` holds them now, so a PATCH with this puts the row back. */
export function undoPatch(s: Session, patch: UpdateSessionInput): UpdateSessionInput {
	return Object.fromEntries((Object.keys(patch) as (keyof UpdateSessionInput)[]).map((k) => [k, s[k as keyof Session]]));
}
