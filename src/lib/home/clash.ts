import { type ClashTask, type Outcomes, outcomes } from "@/core";
import type { Row } from "@/lib/home/edit";

export const NEW_ID = "new";
const URGENT_MIN = 180;

/** What the student is adding, in minutes on today's clock: a flexible task has `due`, a fixed block has `at`. */
export interface NewItem {
	title: string;
	len: number;
	due?: number;
	at?: [number, number];
}

export interface Clash {
	tasks: ClashTask[];
	fixed: boolean;
	out: Outcomes;
}

/**
 * Whether adding `item` takes time that urgent tasks (due within 3 h, today) need before their deadlines.
 * `slots` is the count of places the preview found for a flexible task; `rows` are today's rows.
 */
export function clashOf(item: NewItem, slots: number, rows: Row[], now: number): Clash | null {
	const end = item.at ? item.at[1] : item.due;
	if (end == null || (!item.at && slots > 0)) return null;
	const byDeadline = (r: Row): [number, number] => {
		const a = Math.max(now, r.due!.at - (r.end - r.start));
		return [a, a + r.end - r.start];
	};
	const urgent = rows
		.filter((r) => !r.fixed && !r.series && !r.done && r.due?.date === r.date && r.due.at > now && r.due.at - now <= URGENT_MIN && r.start < end)
		.sort((a, b) => a.due!.at - b.due!.at);
	const hit = item.at ? urgent.filter((r) => Math.min(byDeadline(r)[1], end) > Math.max(byDeadline(r)[0], item.at![0])) : urgent.slice(0, 2);
	if (item.at ? hit.length !== 1 : !hit.length) return null;
	const mine: ClashTask = item.at
		? { id: NEW_ID, due: end, len: end - item.at[0], isNew: true, at: item.at }
		: { id: NEW_ID, due: end, len: item.len, isNew: true };
	const tasks = [...hit.map((r) => ({ id: r.id, due: r.due!.at, len: r.end - r.start })), mine].sort((a, b) => a.due - b.due);
	const last = Math.max(...tasks.map((x) => x.due));
	// shortcut: a fixed row inside the span makes split and overlap land on it; upgrade when students hit it.
	if (rows.some((r) => r.fixed && r.end > now && r.start < last)) return null;
	const out = outcomes(now, tasks);
	return item.at && out.short <= 0 ? null : { tasks, fixed: !!item.at, out };
}
