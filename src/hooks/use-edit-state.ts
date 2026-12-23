import { zonedDate } from "@/core";
import type { EditPreview, Session, UpdateSessionInput } from "@/shared";
import { EDIT_NOTE_MAX } from "@/shared";
import { isAxiosError } from "axios";
import { format } from "date-fns";
import * as Haptics from "expo-haptics";
import { useEffect, useMemo, useRef, useState } from "react";
import { editText } from "@/api/nlu";
import { patchSeries, previewEdit, undoPlan, updateSession } from "@/api/tasks";
import { useToast } from "@/components/ui/toast";
import { useOffline } from "@/hooks/use-offline";
import { useRemoveSessions } from "@/hooks/use-remove-sessions";
import { fallbackText } from "@/lib/fallback-toast";
import { clock, weekdayOf } from "@/lib/home/edit";
import { type Change, changesOf, deleteScopes, dueText, movedTimes, saidOf, sentence } from "@/lib/home/edit-diff";
import { editPatch, undoPatch } from "@/lib/home/edit-fields";
import { kindOf } from "@/lib/home/kind";
import { t } from "@/lib/i18n";
import { type SeriesWords, seriesEdit, seriesTotal, seriesWords } from "@/lib/series";
import { showErrorToast } from "@/lib/task-toasts";
import { UNDO_WINDOW_MS } from "@/lib/undo";

/** What the sheet says back to the line (mockups/app.js `MSG`), or "" when the line was taken. */
export type EditMsg = "" | "unclear" | "full" | "same" | "last" | "offline" | "quota";

/** A change that waits for Save: the patch, what the server says it does, and the series part. */
interface Pending {
	patch: UpdateSessionInput;
	preview: EditPreview | null;
	said: string[];
	/** The series words of the line, when it has any. */
	words: SeriesWords | null;
	/** Sittings after the series words. */
	total: number;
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

/** "T2, T4 and T6". */
const andList = (names: string[]) =>
	names.length > 1 ? t("{list} and {last}", { list: names.slice(0, -1).join(", "), last: names.at(-1) as string }) : (names[0] ?? "");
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
	const [asking, setAsking] = useState<ReturnType<typeof deleteScopes> | null>(null);
	const busy = useRef(false);
	/** What is in flight, for the buttons: they stay disabled until it settles. */
	const [loading, setLoading] = useState<"preview" | "save" | null>(null);
	const source = useRef<"typed" | "voice">("typed");
	const wall = useMemo(() => zonedDate(now.toISOString(), tz), [now, tz]);

	// The sittings that go together: a repeat, a prep plan or a split plan, in time order.
	const group = useMemo(() => {
		const same = (s: Session) =>
			session.seriesId
				? s.seriesId === session.seriesId
				: session.prepForSessionId
					? s.prepForSessionId === session.prepForSessionId
					: session.planGroupId
						? s.planGroupId === session.planGroupId
						: false;
		const rows = [session, ...sessions.filter((s) => s.id !== session.id && same(s))];
		return rows.filter((s) => s.scheduledStartTime).sort((a, b) => Date.parse(a.scheduledStartTime as string) - Date.parse(b.scheduledStartTime as string));
	}, [session, sessions]);
	const own = Math.max(
		0,
		group.findIndex((s) => s.id === session.id),
	);
	const startsOf = () => group.map((s) => zonedDate(s.scheduledStartTime as string, tz));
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
			const sw = session.seriesId ? seriesWords(words, wall, { total: group.length, own: own + 1 }) : null;
			const total = sw ? seriesTotal(sw, startsOf(), own + 1) : group.length;
			const viaSeries = !!sw && (sw.scope !== "one" || sw.stop || sw.count !== undefined);
			const rest = sw ? sw.rest : words;
			const base = pending?.preview?.session ?? session;
			const fields = rest
				? await editText({
						text: rest,
						source: from,
						title: base.title,
						note: base.note?.slice(0, EDIT_NOTE_MAX) ?? null,
						ref: { y: wall.getFullYear(), m: wall.getMonth() + 1, d: wall.getDate(), h: wall.getHours(), mi: wall.getMinutes() },
					})
				: {};
			if (!viaSeries && !Object.keys(fields).length) return setMsg("unclear");
			const patch = editPatch(fields, base, tz);
			const merged = { ...pending?.patch, ...patch };
			if (viaSeries && total === group.length && !Object.keys(patch).length)
				return setMsg(own + 1 === group.length && sw?.count !== undefined ? "last" : "same");
			if (!Object.keys(patch).length && !(viaSeries && total !== group.length)) return setMsg("same");

			const preview = Object.keys(merged).length ? await previewEdit(session.id, merged) : null;
			const before = pending?.preview?.session ?? session;
			const said = [
				...(preview ? saidOf(before, preview.session, tz) : []),
				...(total > group.length ? [t("Add {count} sessions", { count: total - group.length })] : []),
				...(total < group.length && !sw?.stop ? [t("Drop {count} sessions", { count: group.length - total })] : []),
				...(sw?.stop ? [t("Series stopped")] : []),
			];
			const next: Pending = { patch: merged, preview, said: [...(pending?.said ?? []), ...said], words: viaSeries ? sw : (pending?.words ?? null), total };
			if (preview?.late) {
				setLate(next);
				return setMsg("full");
			}
			if (!said.length && !preview?.moved.length) return setMsg("same");
			setLate(null);
			setPending(next);
			setText("");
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
	const repeatChanged = !!pending && pending.total !== group.length;
	const movedLines: MovedLine[] = (preview?.moved ?? []).map((m) => ({
		id: m.id,
		title: m.title,
		kind: kindOf({ ...session, type: m.type, prepForSessionId: null }),
		...movedTimes(m, tz),
	}));
	const count = changes.length + (repeatChanged ? 1 : 0) + movedLines.length;

	// The day behind the sheet shows the change: this row and every row that moves with it.
	useEffect(() => {
		if (!preview) return onPreview(null);
		const moved = preview.moved.flatMap((m) => {
			const s = sessions.find((x) => x.id === m.id);
			return s ? [{ ...s, scheduledStartTime: m.to }] : [];
		});
		onPreview([preview.session, ...moved]);
	}, [preview]);
	useEffect(() => () => onPreview(null), []);

	const save = async () => {
		if (!pending || busy.current) return;
		busy.current = true;
		setLoading("save");
		const { patch, words, said } = pending;
		// A series patch carries the time and length for its sittings, this one included.
		const row: UpdateSessionInput = { ...patch };
		let series = null;
		if (words) {
			const start = patch.scheduledStartTime ? zonedDate(patch.scheduledStartTime, tz) : null;
			series = seriesEdit(
				words,
				{ startTime: start ? clock(minutesOf(start)) : undefined, durationMinutes: patch.durationMinutes },
				dayOf(startsOf()[own] ?? wall),
			);
			delete row.scheduledStartTime;
			delete row.durationMinutes;
		}
		const was = undoPatch(session, row);
		let seriesPlan: string | null | undefined = null;
		try {
			const { stop, ...body } = series ?? {};
			void stop;
			seriesPlan =
				series && session.seriesId ? (await patchSeries(session.seriesId, { ...body, scope: body.scope ?? "one", fromSessionId: session.id })).planId : null;
			const saved = Object.keys(row).length ? await updateSession(session.id, row) : null;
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
						void (async () => {
							if (saved?.planId) await undoPlan(saved.planId);
							if (saved) await updateSession(session.id, was);
							if (seriesPlan) await undoPlan(seriesPlan);
						})().catch(() => toast({ title: t("Couldn't save"), variant: "destructive" })),
				},
			});
			// `sessions` carries the preview, so a row the plan moved takes its old start from the plan.
			const from = new Map<string, string | null>();
			if (series?.startTime) for (const s of group) from.set(s.id, s.scheduledStartTime ?? null);
			if (series?.startTime || (saved && at(saved.scheduledStartTime) !== at(session.scheduledStartTime))) from.set(session.id, session.scheduledStartTime ?? null);
			for (const m of preview?.moved ?? []) if (at(m.from) !== at(m.to)) from.set(m.id, m.from);
			if (from.size) onMoved(from);
			onClose();
		} catch (error) {
			// The series moved but this row did not: put the series back, so "Couldn't save" is true.
			if (seriesPlan) await undoPlan(seriesPlan).catch(() => {});
			showErrorToast(toast, error, "Couldn't save");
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
		prep: exam && session.prepForSessionId ? { title: exam.title, done: group.filter((s) => s.completedAt).length, total: group.length } : null,
		repeat: session.seriesId
			? {
					days: andList(
						[...new Map(group.map((s) => zonedDate(s.scheduledStartTime as string, tz)).map((d) => [d.getDay(), weekdayOf(dayOf(d))]))]
							.sort(([a], [b]) => ((a + 6) % 7) - ((b + 6) % 7))
							.map(([, name]) => name),
					),
					done: group.filter((s) => s.completedAt || endOf(s) <= now.getTime()).length,
					total: repeatChanged && pending ? pending.total : group.length,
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
		review,
		openReview: () => setReview(true),
		closeReview: () => setReview(false),
		changes,
		repeatChanged,
		repeatTotal: pending?.total ?? group.length,
		moved: movedLines,
		info: rowsInfo,
		fresh,
		asking,
		keep: () => setAsking(null),
		removeScope: (ids: string[]) => remove(ids, onClose, session.title),
		submit,
		keepLate,
		discard,
		save,
		del,
		hintCtx: {
			series: !!session.seriesId,
			prep: !!session.prepForSessionId,
			place: !!session.location,
			upcoming: group.filter((s) => endOf(s) > now.getTime() && !s.completedAt).length,
		},
	};
}
