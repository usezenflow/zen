import { zonedDate, zonedWallClockToUtc } from "@/core";
import type { CreateSessionInput, EditFields, EditPreview, SeriesText, Session, SittingsEdit, UpdateSessionInput } from "@/shared";
import { EDIT_NOTE_MAX, isFlexible, MAX_SERIES_ROWS } from "@/shared";
import { isAxiosError } from "axios";
import { format } from "date-fns";
import * as Haptics from "expo-haptics";
import { useEffect, useMemo, useRef, useState } from "react";
import { editText } from "@/api/nlu";
import { createSession, getSessionDetails, listSessionsSpan, patchSeries, previewEdit, previewSeries, previewSessionsBatch, removeSession, undoPlan, updateSession } from "@/api/tasks";
import { repeatText, spanText } from "@/components/home/repeat-editor";
import type { Reach } from "@/components/home/scope-menu";
import { useToast } from "@/components/ui/toast";
import { useOffline } from "@/hooks/use-offline";
import { removeLater, useRemoveSessions } from "@/hooks/use-remove-sessions";
import { fallbackText } from "@/lib/fallback-toast";
import { coveredBy } from "@/lib/home/covers";
import { clock, wdmOf } from "@/lib/home/edit";
import { type Change, changesOf, deleteScopes, dueText, movedTimes, saidOf, sentence } from "@/lib/home/edit-diff";
import { editPatch, undoPatch } from "@/lib/home/edit-fields";
import { isDueMark, kindOf, samePrep } from "@/lib/home/kind";
import { allPlaced, dropped, movedDays, movesBy, newSittings, nextDays, type Sitting, sittingsText } from "@/lib/home/sittings";
import { t } from "@/lib/i18n";
import { type SeriesWords, seriesDays, seriesEdit, seriesWords } from "@/lib/series";
import { reportError } from "@/lib/palette/errors";
import { showErrorToast } from "@/lib/task-toasts";
import { UNDO_WINDOW_MS } from "@/lib/undo";
import { weekdayOfDay } from "@/zen/lib/nlu/reader/repeat";
import { unshort } from "@/zen/lib/nlu/reader/short";
import { sittingsIn } from "@/zen/lib/nlu/reader/sittings";

/** What the sheet says back to the line (mockups/app.js `MSG`), or "" when the line was taken. */
export type EditMsg = "" | "unclear" | "full" | "same" | "last" | "none" | "offline" | "quota" | "clash";

/** A session the line adds: where it lands, and the create that saves it there. */
interface Added extends Sitting {
	input: CreateSessionInput;
}
const NEW = "new:";
/** A previewed session that is not saved yet. */
export const isNewSitting = (id: string) => id.startsWith(NEW);

/** A change that waits for Save: the patch, what the server says it does, and the series part. */
interface Pending {
	patch: UpdateSessionInput;
	preview: EditPreview | null;
	said: string[];
	/** The series words of the lines so far, when they have any. */
	words: SeriesWords | null;
	/** The local days of the series after them. */
	days: string[];
	/** What a repeat's change of time or words reaches. */
	reach: Reach;
	adds: Added[];
	/** Ids of the sittings that leave. */
	drops: string[];
}

export interface MovedLine {
	id: string;
	title: string;
	kind: ReturnType<typeof kindOf>;
	from: string;
	to: string;
}

const at = (iso: string | null | undefined) => (iso ? Date.parse(iso) : null);

/**
 * Of `sessions`, the ids not at the start they had in `from`: what the "moved" tag marks. An undo puts the start
 * back, so the tag goes with it wherever the undo came from. A null start is a new row; the rows split off it count too.
 */
export function movedIds(sessions: Session[], from: ReadonlyMap<string, string | null>): Set<string> {
	const moved = (s: Session) => (from.has(s.id) ? at(s.scheduledStartTime) !== at(from.get(s.id)) : !!s.planGroupId && from.get(s.planGroupId) === null);
	return new Set(sessions.filter(moved).map((s) => s.id));
}

/** What of a patch each line of the review stands for. */
const KEYS: Record<Change["field"], (keyof UpdateSessionInput)[]> = {
	when: ["scheduledStartTime", "durationMinutes", "days", "windows", "clocks", "notBefore"],
	due: ["deadline"],
	title: ["title"],
	place: ["location"],
	note: ["note"],
	remind: ["reminderMinutes"],
};
const TEXT = ["title", "note", "location", "reminderMinutes"] as const;
/** The words of a patch: what a whole series can share. */
const textOf = (patch: UpdateSessionInput): SeriesText => Object.fromEntries(TEXT.filter((k) => patch[k] !== undefined).map((k) => [k, patch[k]]));
/** `next` on top of `was`: a new end replaces the old one, whichever way it was said. */
const joined = (was: SeriesWords | null, next: SeriesWords): SeriesWords => {
	if (!was) return next;
	const kept = next.until || next.count !== undefined || next.stop ? { ...was, until: undefined, count: undefined, stop: false } : was;
	const said = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined));
	return { ...kept, ...said, stop: next.stop || kept.stop, ...((was.skip || next.skip) && { skip: [...(was.skip ?? []), ...(next.skip ?? [])] }) };
};
const dayOf = (d: Date) => format(d, "yyyy-MM-dd");
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

/**
 * The state of the item sheet. A line goes to the server reader, becomes a patch, and the server previews it:
 * where the row lands and what moves with it. Nothing is saved until Save; Cancel drops it. A second line builds on the first.
 */
export function useEditState({
	session,
	sessions,
	tz,
	now,
	onPreview,
	onMoved,
	onClose,
}: {
	session: Session;
	sessions: Session[];
	tz: string;
	now: Date;
	onPreview: (changed: Session[] | null) => void;
	onMoved: (from: Map<string, string | null>) => void;
	onClose: () => void;
}) {
	const { toast } = useToast();
	const remove = useRemoveSessions();
	const offline = useOffline();
	const kind = kindOf(session);
	const [text, setText] = useState("");
	const [msg, setMsg] = useState<EditMsg>("");
	const [pending, setPending] = useState<Pending | null>(null);
	/** A preview with no room before the deadline, held until the student keeps it late. */
	const [late, setLate] = useState<Pending | null>(null);
	const [review, setReview] = useState(false);
	/** The fixed events the waiting change would land on, once Save found them. */
	const [covered, setCovered] = useState<Session[]>([]);
	const [asking, setAsking] = useState<ReturnType<typeof deleteScopes> | null>(null);
	const busy = useRef(false);
	/** What is in flight, for the buttons: they stay disabled until it settles. */
	const [loading, setLoading] = useState<"preview" | "save" | null>(null);
	const source = useRef<"typed" | "voice">("typed");
	const wall = useMemo(() => zonedDate(now.toISOString(), tz), [now, tz]);

	// A long series runs past the days the calendar holds; its end and count need every sitting.
	const [series, setSeries] = useState<Session[]>([]);
	useEffect(() => {
		if (!session.seriesId) return;
		let alive = true;
		getSessionDetails(session.id).then(
			(s) => alive && setSeries(s.seriesSessions ?? []),
			(error) => reportError("series", error),
		);
		return () => void (alive = false);
	}, [session.id, session.seriesId]);

	// The sittings that go together: a repeat, a prep plan or a split plan, in time order.
	const group = useMemo(() => {
		const same = (s: Session) =>
			session.seriesId
				? s.seriesId === session.seriesId
				: session.prepForSessionId
					? samePrep(s, session)
					: session.planGroupId
						? s.planGroupId === session.planGroupId
						: false;
		const seen = new Set(series.map((s) => s.id));
		const rows = [session, ...[...series, ...sessions.filter((s) => !seen.has(s.id))].filter((s) => s.id !== session.id && same(s))];
		return rows.filter((s) => s.scheduledStartTime).sort((a, b) => Date.parse(a.scheduledStartTime as string) - Date.parse(b.scheduledStartTime as string));
	}, [session, sessions, series]);
	const own = Math.max(
		0,
		group.findIndex((s) => s.id === session.id),
	);
	const startOf = (s: Session) => zonedDate(s.scheduledStartTime as string, tz);
	const groupDays = useMemo(() => [...new Set(group.map((s) => dayOf(zonedDate(s.scheduledStartTime as string, tz))))].sort(), [group, tz]);
	const exam = session.prepForSessionId ? sessions.find((s) => s.id === session.prepForSessionId) : undefined;
	const endOf = (s: Session) => Date.parse(s.scheduledStartTime as string) + s.durationMinutes * 60_000;

	useEffect(() => {
		if (!offline) setMsg((m) => (m === "offline" ? "" : m));
	}, [offline]);

	const fail = (error: unknown) => {
		if (isAxiosError(error) && error.response?.status === 429) return setMsg("quota");
		if (isAxiosError(error) && !error.response) return setMsg("offline");
		showErrorToast(toast, error, "Couldn't save");
	};

	const sittings = useMemo<Sitting[]>(() => group.map((s) => ({ id: s.id, start: zonedDate(s.scheduledStartTime as string, tz), end: zonedDate(new Date(endOf(s)).toISOString(), tz) })), [group, tz]);
	/** An exam, a synced class and a due mark have no sittings of the student's to add or drop. */
	const addable = session.type !== "EXAM" && !(session.type === "LECTURE" && session.source !== "USER") && !isDueMark(session);

	const ahead = group.find((s) => !s.completedAt && endOf(s) > now.getTime()) ?? session;
	/** The first sitting a series change touches: this one for "từ giờ" and "dừng", the day said, else the first still ahead. */
	const fromOf = (w: SeriesWords | null) =>
		w?.stop || w?.here ? session : (w?.since && group.find((s) => dayOf(startOf(s)) >= (w.since as string))) || ahead;
	const sameDay = (patch: UpdateSessionInput) =>
		!patch.scheduledStartTime || (!!session.scheduledStartTime && dayOf(zonedDate(patch.scheduledStartTime, tz)) === dayOf(startOf(session)));
	const retimed = (patch: UpdateSessionInput) => patch.scheduledStartTime !== undefined || patch.durationMinutes !== undefined;
	/** A change a series could share, so the sheet asks how far it goes. Series words with a time already say. */
	const askReach = (p: Pending) => !!session.seriesId && (Object.keys(textOf(p.patch)).length > 0 || (!p.words && retimed(p.patch) && sameDay(p.patch)));

	/** The adds and drops that wait once `edits` join them, or what to say. The server finds each new sitting its time. */
	const sit = async (edits: SittingsEdit[]): Promise<Pick<Pending, "adds" | "drops"> | EditMsg> => {
		if (!addable) return "unclear";
		let adds = pending?.adds ?? [];
		let drops = pending?.drops ?? [];
		const done = new Set(group.filter((s) => s.completedAt || endOf(s) <= now.getTime()).map((s) => s.id));
		const open = () => [...sittings.filter((s) => !done.has(s.id) && !drops.includes(s.id)), ...adds].sort((a, b) => +a.start - +b.start);
		const like = pending?.preview?.session ?? session;
		const growth = session.seriesId ? nextDays(groupDays, dayOf(startOf(ahead))) : undefined;
		for (const e of edits) {
			if (e.drop) {
				const ids = dropped(e, open(), session.id);
				if (!ids.length) return "none";
				adds = adds.filter((a) => !ids.includes(a.id));
				drops = [...drops, ...ids.filter((id) => !isNewSitting(id))];
				if (!open().length) return "last";
				continue;
			}
			const probes = newSittings(e, like, [...sittings, ...adds], wall, tz, growth);
			if (!probes?.length) return "full";
			if (group.length + adds.length + probes.length > MAX_SERIES_ROWS) return "full";
			const { items } = await previewSessionsBatch({ items: [...adds.map((a) => a.input), ...probes] });
			const found = items.slice(adds.length);
			if (!allPlaced(found)) return "full";
			const from = 1 + Math.max(-1, ...adds.map((a) => Number(a.id.slice(NEW.length))));
			adds = [
				...adds,
				...found.map(({ slots: [slot] }, i): Added => {
					const { title, note, location, reminderMinutes, deadline } = probes[i] as CreateSessionInput & { reminderMinutes?: number[]; deadline?: string };
					const said = { type: session.type, title, note, location, reminderMinutes, durationMinutes: slot.durationMinutes, joins: session.id };
					const input = (isFlexible(session) ? { ...said, deadline, sittings: [slot] } : { ...said, scheduledStartTime: slot.start }) as CreateSessionInput;
					return { id: `${NEW}${from + i}`, start: zonedDate(slot.start, tz), end: zonedDate(new Date(Date.parse(slot.start) + slot.durationMinutes * 60_000).toISOString(), tz), input };
				}),
			];
		}
		return { adds, drops };
	};
	const startsOf = (ids: string[]) => sittings.filter((s) => ids.includes(s.id)).map((s) => s.start);
	const sittingLines = (p: Pick<Pending, "adds" | "drops">) => [
		...(p.adds.length ? [sittingsText("Add {count} sessions", p.adds.map((a) => a.start))] : []),
		...(p.drops.length ? [sittingsText("Drop {count} sessions", startsOf(p.drops))] : []),
	];

	/**
	 * Previews series words and fields on top of what already waits, and holds them for Save. Returns what to say, "" when taken.
	 */
	const hold = async (sw: SeriesWords | null, { sittings: edits, ...said }: EditFields, reach?: Reach): Promise<EditMsg> => {
		const base = pending?.preview?.session ?? session;
		const sat = edits ? await sit(edits) : undefined;
		if (typeof sat === "string") return sat;
		let fields: EditFields = said;
		let next = sw;
		// "tất cả 1h sáng" on a series at 23:30 is the night it already runs into, so each sitting goes to the next day.
		const overnight = !!next?.rest && next.scope === "following" && !fields.range && !fields.days && !fields.shift && fields.time !== undefined && fields.time < 5 * 60 && minutesOf(startOf(base)) >= 20 * 60;
		const moves = next ? (overnight ? 1 : movesBy(next, fields, dayOf(startOf(fromOf(next))))) : 0;
		if (next && moves) {
			// "tất cả lùi 1 ngày", "tất cả sang tuần sau": every sitting ahead moves, none is dropped.
			// Series words that already wait would be undone by a move of the saved days.
			const moved = pending?.words ? null : movedDays(groupDays, dayOf(startOf(fromOf(next))), moves);
			if (!moved || (moved.start as string) < dayOf(wall)) return moved ? "full" : "unclear";
			next = { ...next, ...moved };
			const { range: _, shift, ...rest } = fields;
			fields = { ...rest, ...(shift?.minutes && { shift: { minutes: shift.minutes } }) };
		}
		if (next && (fields.range || fields.days)) {
			// "tất cả sang thứ 5" is the days of the series, "tất cả trước 10/1" its end; neither moves one sitting.
			const { range, days, latest, ...rest } = fields;
			fields = rest;
			const long = !!range?.to && Date.parse(range.to) - Date.parse(range.from) >= 6 * 864e5;
			// "tất cả tuần sau 19h": the sittings of that week take the change, the others stay.
			if (long && !latest && next.scope === "following" && !next.start && !next.until && Object.keys(fields).length) next = { ...next, scope: "range", since: range?.from, until: range?.to };
			else if (long && !latest && !Object.keys(fields).length) return "unclear";
			else if (latest || long) next = { ...next, until: next.until ?? range?.to, ...(!latest && { start: next.start ?? range?.from }) };
			else next = { ...next, byday: next.byday ?? [...new Set((days ?? [range!.from, ...(range!.to ? [range!.to] : [])]).map(weekdayOfDay))] };
		}
		const words = next ? joined(pending?.words ?? null, next) : (pending?.words ?? null);
		const had = pending?.days ?? groupDays;
		const from = fromOf(words);
		const days = words ? seriesDays(words, groupDays, dayOf(startOf(from))) : had;
		if (words && !days.length) return "last";
		if (days.length > MAX_SERIES_ROWS) {
			toast({ title: t("A series has at most {n} sessions", { n: MAX_SERIES_ROWS }), variant: "warning" });
			return "";
		}
		const patch = editPatch(fields, base, tz);
		if (patch.scheduledStartTime && !next) {
			const at = Date.parse(patch.scheduledStartTime), end = at + (patch.durationMinutes ?? base.durationMinutes) * 60_000;
			// "hôm nay" at a clock already gone, or the hours of another sitting of the same series
			const gone = fields.time === undefined && fields.end === undefined && at < now.getTime() && Date.parse(base.scheduledStartTime ?? "") >= now.getTime();
			if (gone || group.some((s) => s.id !== session.id && !s.completedAt && Date.parse(s.scheduledStartTime as string) < end && at < endOf(s))) return "full";
		}
		const shifted = days.join() !== had.join() || !!next?.stop;
		if (!Object.keys(patch).length && !shifted && !sat) return next?.count !== undefined && own + 1 === group.length ? "last" : "same";
		return waitWith({ ...pending?.patch, ...patch }, words, days, reach ?? pending?.reach ?? "one", sat);
	};

	/** Previews the whole change and holds it for Save. */
	const waitWith = async (
		merged: UpdateSessionInput,
		words: SeriesWords | null,
		days: string[],
		reach: Reach,
		{ adds, drops }: Pick<Pending, "adds" | "drops"> = { adds: pending?.adds ?? [], drops: pending?.drops ?? [] },
	): Promise<EditMsg> => {
		// One sitting moved to another day and a change of the whole series do not save together: neither is dropped unsaid.
		const wide = words ?? (pending?.reach === "all" && retimed(pending.patch) && sameDay(pending.patch));
		if (wide && merged.scheduledStartTime && !sameDay(merged)) return "unclear";
		const preview = Object.keys(merged).length ? await previewEdit(session.id, merged) : null;
		// The net change, however many steps it took; the repeat row above names the weekdays.
		const lines = [
			...(preview ? saidOf(session, preview.session, tz) : []),
			...(words?.stop ? [t("Series stopped")] : days.join() !== groupDays.join() ? [spanText(days)] : []),
			...sittingLines({ adds, drops }),
		];
		const held: Pending = { patch: merged, preview, said: lines, words, days, reach, adds, drops };
		if (preview?.late) {
			setLate(held);
			return "full";
		}
		setLate(null);
		// Back to how it was: nothing waits any more.
		if (!lines.length && !preview?.moved.length) {
			setPending(null);
			setReview(false);
			return pending ? "" : "same";
		}
		setPending(held);
		return "";
	};

	/** Reads `line`, previews what it does on top of what already waits, and holds it for Save. */
	const submit = async (line = text, from: "typed" | "voice" = source.current): Promise<void> => {
		const words = line.trim();
		if (!words || busy.current) return;
		setText(line);
		if (offline) return setMsg("offline");
		busy.current = true;
		setLoading("preview");
		setMsg("");
		try {
			const had = pending?.days ?? groupDays;
			const read = (line: string) =>
				editText({
					text: line,
					source: from,
					title: base.title,
					note: base.note?.slice(0, EDIT_NOTE_MAX) ?? null,
					ref: { y: wall.getFullYear(), m: wall.getMonth() + 1, d: wall.getDate(), h: wall.getHours(), mi: wall.getMinutes() },
				});
			const base = pending?.preview?.session ?? session;
			const sw = session.seriesId ? seriesWords(words, wall, { total: had.length, own: Math.min(own + 1, had.length), days: had }) : null;
			// "thêm 2 buổi" grows a repeat by its rule; with a day, a time or a length it is those sittings only.
			const asked = session.seriesId ? sittingsIn(unshort(words)) : undefined;
			// "xóa các buổi sau" ends the series: no sittings to count.
			if (!sw?.stop && asked?.said.every((s) => !s.weak) && asked.said.some((s) => s.text || s.here || s.daily)) {
				const fields = await read(words);
				// "bỏ buổi đầu" counts nothing: the series words below know which one it is.
				if (fields.sittings || !sw?.skip) {
					if (!fields.sittings) return setMsg("unclear");
					const said = await hold(null, fields);
					if (said) return setMsg(said);
					return setText("");
				}
			}
			const viaSeries = !!sw && (sw.scope !== "one" || sw.stop);
			const rest = sw ? sw.rest : words;
			const fields = rest ? await read(rest) : {};
			if (!viaSeries && !Object.keys(fields).length) return setMsg("unclear");
			// "tất cả tên là …": the scope is said, so the words go to the whole series too.
			const said = await hold(viaSeries ? sw : null, fields, viaSeries ? "all" : undefined);
			if (said) return setMsg(said);
			setText("");
		} catch (error) {
			fail(error);
		} finally {
			busy.current = false;
			setLoading(null);
		}
	};

	/** The same from the repeat controls: a rule, or a time and length for every sitting ahead. */
	const setRepeat = async (rule: Partial<SeriesWords>, fields: EditFields): Promise<void> => {
		if (busy.current) return;
		if (offline) return setMsg("offline");
		busy.current = true;
		setLoading("preview");
		setMsg("");
		try {
			setMsg(await hold({ scope: "following", stop: false, rest: "", ...rule }, fields, "all"));
		} catch (error) {
			fail(error);
		} finally {
			busy.current = false;
			setLoading(null);
		}
	};

	/** Takes one line of the review out of the waiting change; the rest is previewed again. */
	const drop = async (field: Change["field"] | "repeat") => {
		if (!pending || busy.current) return;
		if (offline) return setMsg("offline");
		const patch = { ...pending.patch };
		if (field !== "repeat") for (const k of KEYS[field]) delete patch[k];
		const [words, days] = field === "repeat" ? [null, groupDays] : [pending.words, pending.days];
		const { adds, drops } = field === "repeat" ? { adds: [], drops: [] } : pending;
		if (!Object.keys(patch).length && days.join() === groupDays.join() && !adds.length && !drops.length) return discard();
		busy.current = true;
		setLoading("preview");
		try {
			const said = await waitWith(patch, words, days, pending.reach, { adds, drops });
			if (said) setReview(false);
			setMsg(said);
		} catch (error) {
			fail(error);
		} finally {
			busy.current = false;
			setLoading(null);
		}
	};

	const keepLate = () => {
		if (!late) return;
		setPending(late);
		setLate(null);
		setMsg("");
		setText("");
	};

	const discard = () => {
		setPending(null);
		setLate(null);
		setReview(false);
		setMsg("");
		setText("");
	};

	const preview = pending?.preview;
	const changes: Change[] = preview ? changesOf(session, preview.session, tz, dayOf(wall)) : [];
	const repeatChanged = !!pending && pending.days.join() !== groupDays.join();
	const movedLines: MovedLine[] = (preview?.moved ?? []).map((m) => ({
		id: m.id,
		title: m.title,
		kind: kindOf({ ...session, type: m.type, prepForSessionId: null }),
		...movedTimes(m, tz),
	}));
	const sittingsChanged = pending ? sentence([...(repeatChanged ? [spanText(pending.days)] : []), ...sittingLines(pending)]) || null : null;
	const count = changes.length + (sittingsChanged ? 1 : 0) + movedLines.length;

	// The day behind the sheet shows the change: this row and every row that moves with it.
	useEffect(() => {
		const news = (pending?.adds ?? []).map(({ id, input }): Session => {
			const { title, durationMinutes, scheduledStartTime, sittings: held } = input as CreateSessionInput & { scheduledStartTime?: string; sittings?: { start: string }[] };
			return { ...session, id, title, durationMinutes, scheduledStartTime: scheduledStartTime ?? held?.[0].start ?? null, completedAt: null };
		});
		if (!preview) return onPreview(news.length ? news : null);
		const moved = preview.moved.flatMap((m) => {
			const s = sessions.find((x) => x.id === m.id);
			return s ? [{ ...s, scheduledStartTime: m.to }] : [];
		});
		onPreview([preview.session, ...moved, ...news]);
	}, [pending]);
	useEffect(() => () => onPreview(null), []);

	const save = async (anyway: boolean) => {
		if (!pending || busy.current) return;
		busy.current = true;
		setLoading("save");
		const { patch, said, adds, drops } = pending;
		const all = !!session.seriesId && pending.reach === "all";
		const words = pending.words ?? (all && retimed(patch) && sameDay(patch) ? { scope: "following" as const, stop: false, rest: "" } : null);
		const row: UpdateSessionInput = { ...patch };
		const text = all ? textOf(patch) : {};
		for (const k of Object.keys(text) as (keyof SeriesText)[]) delete row[k];
		let series = null;
		if (words) {
			// The series patch carries the time and length for its sittings, this one included.
			const start = patch.scheduledStartTime ? zonedDate(patch.scheduledStartTime, tz) : null;
			series = seriesEdit(words, { startTime: start ? clock(minutesOf(start)) : undefined, durationMinutes: patch.durationMinutes }, dayOf(startOf(session)));
			delete row.scheduledStartTime;
			delete row.durationMinutes;
		}
		const seriesId = session.seriesId as string;
		const seriesPatch = () => {
			const { stop: _, ...body } = series!;
			return { ...body, scope: body.scope ?? "one", fromSessionId: fromOf(words).id, alsoId: session.id };
		};
		if (!anyway) {
			try {
				const own = preview?.session;
				const spans = [
					...(series ? await previewSeries(seriesId, seriesPatch()) : []),
					...(!series && own?.scheduledStartTime && (at(own.scheduledStartTime) !== at(session.scheduledStartTime) || own.durationMinutes !== session.durationMinutes)
						? [{ start: own.scheduledStartTime, durationMinutes: own.durationMinutes }]
						: []),
					...adds.map((a) => ({ start: zonedWallClockToUtc(a.start, tz).toISOString(), durationMinutes: (+a.end - +a.start) / 60_000 })),
				];
				if (spans.length) {
					const starts = spans.map((s) => Date.parse(s.start));
					const near = await listSessionsSpan(new Date(Math.min(...starts) - 864e5), new Date(Math.max(...starts) + 864e5));
					const mine = new Set(group.map((s) => s.id));
					const hit = coveredBy(spans, near.filter((s) => !mine.has(s.id) && (!session.seriesId || s.seriesId !== session.seriesId)));
					if (hit.length) {
						setCovered(hit);
						setReview(false);
						setMsg("clash");
						busy.current = false;
						setLoading(null);
						return;
					}
				}
			} catch (error) {
				fail(error);
				busy.current = false;
				setLoading(null);
				return;
			}
		}
		setMsg("");
		const was = undoPatch(session, row);
		/** Newest first: what Undo runs, and what a half-done save takes back. */
		const undo: (() => Promise<unknown>)[] = [];
		const takeBack = async () => {
			const failed: unknown[] = [];
			for (const step of undo) await step().catch((error) => failed.push(error));
			if (failed.length) throw failed[0];
		};
		try {
			if (Object.keys(text).length) {
				const res = await patchSeries(seriesId, { fromSessionId: session.id, scope: "all", text });
				undo.unshift(() => patchSeries(seriesId, { fromSessionId: session.id, scope: "all", restore: res.was }));
			}
			if (series) {
				const { planId } = await patchSeries(seriesId, seriesPatch());
				undo.unshift(() => undoPlan(planId));
			}
			const saved = Object.keys(row).length ? await updateSession(session.id, row) : null;
			// A new deadline may place the row again: Undo names the old start, or the server would place it once more.
			if (saved && !row.scheduledStartTime && at(saved.scheduledStartTime) !== at(session.scheduledStartTime) && session.scheduledStartTime) Object.assign(was, { scheduledStartTime: session.scheduledStartTime, durationMinutes: session.durationMinutes });
			if (saved) undo.unshift(...(saved.planId ? [() => undoPlan(saved.planId as string)] : []), () => updateSession(session.id, was));
			const made: string[] = [];
			for (const { input } of adds) {
				const { id: added } = await createSession(input);
				made.push(added);
				undo.unshift(() => removeSession(added));
			}
			if (drops.length) {
				const back = removeLater(drops, (error) => showErrorToast(toast, error, "Couldn't delete"));
				undo.unshift(async () => back());
			}
			void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
			const fell = preview
				? fallbackText([
						{
							...preview.session,
							outside: preview.outside,
							early: preview.early,
							start: preview.session.scheduledStartTime ? zonedDate(preview.session.scheduledStartTime, tz) : null,
						},
					])
				: null;
			toast({
				title: fell?.title ?? (count > 1 ? t("Saved {count} changes", { count }) : t("Saved")),
				...(fell ? { description: fell.description, variant: "warning" as const } : count > 1 ? {} : { description: sentence(said) }),
				icon: "calendar-clock",
				duration: UNDO_WINDOW_MS,
				action: {
					label: t("Undo"),
					onPress: () =>
						void takeBack().catch(() => toast({ title: t("Couldn't save"), variant: "destructive" })),
				},
			});
			// `sessions` carries the preview, so a row the plan moved takes its old start from the plan.
			const from = new Map<string, string | null>();
			if (series?.startTime) for (const s of group) from.set(s.id, s.scheduledStartTime ?? null);
			if (series?.startTime || (saved && at(saved.scheduledStartTime) !== at(session.scheduledStartTime))) from.set(session.id, session.scheduledStartTime ?? null);
			for (const added of made) from.set(added, null);
			for (const m of preview?.moved ?? []) if (at(m.from) !== at(m.to)) from.set(m.id, m.from);
			if (from.size) onMoved(from);
			onClose();
		} catch (error) {
			// The series moved but this row did not: put the series back, so "Couldn't save" is true.
			const back = await takeBack().then(() => true, () => false);
			if (back) showErrorToast(toast, error, "Couldn't save");
			else {
				reportError("series", error);
				toast({ title: t("Partly saved"), description: t("Check these sessions in your calendar"), variant: "destructive" });
			}
		} finally {
			busy.current = false;
			setLoading(null);
		}
	};

	// A one-off goes at once with an Undo; a repeat, prep plan or split plan asks how far.
	const del = () => {
		const rows = group.map((s) => ({ id: s.id, start: Date.parse(s.scheduledStartTime as string), end: endOf(s), done: !!s.completedAt }));
		const picks = deleteScopes(rows, session.id, now.getTime());
		if (picks.length > 1) return setAsking(picks);
		remove(picks[0].ids, onClose, session.title);
	};

	const rowsInfo = {
		place: session.location,
		note: session.note,
		due: dueText(preview?.session ?? session, tz),
		prep: exam && session.prepForSessionId ? { title: exam.title, kind: kindOf(exam), done: group.filter((s) => s.completedAt).length, total: group.length } : null,
		repeat: session.seriesId
			? {
					text: repeatText(pending?.days ?? groupDays),
					span: spanText(pending?.days ?? groupDays),
					done: group.filter((s) => s.completedAt || endOf(s) <= now.getTime()).length,
					total: (pending?.days ?? groupDays).length,
				}
			: null,
	};
	const fresh = {
		when: changes.some((c) => c.field === "when"),
		due: changes.some((c) => c.field === "due"),
		repeat: repeatChanged,
	};

	return {
		kind,
		session: preview?.session ?? session,
		text,
		type: (next: string) => {
			setText(next);
			setMsg("");
		},
		setSource: (s: "typed" | "voice") => {
			source.current = s;
		},
		msg,
		loading,
		late,
		pending: pending && { sentence: sentence(pending.said), count },
		/** How far the waiting change goes, when the series could share it. */
		reach: pending && askReach(pending) ? pending.reach : null,
		setReach: (reach: Reach) => {
			setMsg((m) => (m === "clash" ? "" : m));
			setPending((p) => p && { ...p, reach });
		},
		setRepeat,
		/** What the repeat controls start from; null off a series. */
		repeat: session.seriesId
			? {
					days: pending?.days ?? groupDays,
					from: dayOf(startOf(ahead)),
					today: dayOf(wall),
					time: minutesOf(startOf(preview?.session ?? session)),
					minutes: (preview?.session ?? session).durationMinutes,
					count: groupDays.length,
				}
			: null,
		review,
		openReview: () => setReview(true),
		closeReview: () => setReview(false),
		drop,
		/** Whether the student said this line; a time the new deadline moved is not theirs to take out. */
		droppable: (field: Change["field"]) => !!pending && KEYS[field].some((k) => k in pending.patch),
		changes,
		/** The repeat and the sittings it gains or loses, in words; null when they stay. */
		sittingsChanged,
		moved: movedLines,
		info: rowsInfo,
		fresh,
		asking,
		keep: () => setAsking(null),
		removeScope: (ids: string[]) => remove(ids, onClose, session.title),
		submit,
		keepLate,
		discard,
		save: () => save(false),
		saveAnyway: () => save(true),
		/** The first fixed event the change lands on, in words, and how many more there are. */
		clash: covered.length
			? { title: covered[0].title, when: `${wdmOf(dayOf(startOf(covered[0])))} ${clock(minutesOf(startOf(covered[0])))}`, more: covered.length - 1 }
			: null,
		del,
		hintCtx: {
			series: !!session.seriesId,
			prep: !!session.prepForSessionId,
			place: !!session.location,
			addable,
			upcoming: group.filter((s) => endOf(s) > now.getTime() && !s.completedAt).length,
		},
	};
}
