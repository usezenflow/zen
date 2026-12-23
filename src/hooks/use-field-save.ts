import type { Session, UpdateSessionInput } from "@/shared";
import { useEffect, useRef, useState } from "react";
import { patchSeries, updateSession } from "@/api/tasks";
import { useToast } from "@/components/ui/toast";
import { noteText } from "@/lib/home/edit-note";
import { t } from "@/lib/i18n";
import { showErrorToast } from "@/lib/task-toasts";
import { UNDO_WINDOW_MS } from "@/lib/undo";

export type Field = "title" | "location" | "note";
const SAVE_DELAY_MS = 200;

const initial = (s: Session): Record<Field, string> => ({ title: s.title, location: s.location ?? "", note: noteText(s.note ?? "") });

/** What each field sends: a title is never empty, an emptied place or note becomes null. */
function patchOf(dirty: Set<Field>, values: Record<Field, string>, saved: Record<Field, string>): UpdateSessionInput {
	const patch: UpdateSessionInput = {};
	for (const f of dirty) {
		const v = values[f].trim();
		if (v === saved[f]) continue;
		if (f === "title") {
			if (v) patch.title = v;
		} else patch[f] = v || null;
	}
	return patch;
}

/**
 * Title, place and note of one session, saved 200 ms after the last keystroke, in order, and on unmount. On a series
 * nothing is saved while typing: leaving the field asks whether the change is for this sitting or the whole series
 * (`asking`, then `choose`). Closed without an answer, it is for this one.
 */
export function useFieldSave(session: Session) {
	const { toast } = useToast();
	const [asking, setAsking] = useState<Field | null>(null);
	const series = session.seriesId;
	const [values, setValues] = useState(() => initial(session));
	const [stored, setStored] = useState<Session | null>(null);
	const live = useRef(values);
	const saved = useRef(values);
	const dirty = useRef(new Set<Field>());
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const chain = useRef<Promise<unknown>>(Promise.resolve());
	const id = useRef(session.id);
	const toastRef = useRef(toast);
	toastRef.current = toast;

	const failed = (sessionId: string, fields: Field[], before: Record<Field, string>, error: unknown) => {
		showErrorToast(toastRef.current, error, "Couldn't save");
		if (id.current !== sessionId) return;
		for (const f of fields) {
			saved.current = { ...saved.current, [f]: before[f] };
			dirty.current.add(f);
		}
	};
	const flush = () => {
		clearTimeout(timer.current);
		const patch = patchOf(dirty.current, live.current, saved.current);
		dirty.current.clear();
		const fields = Object.keys(patch) as Field[];
		if (!fields.length) return;
		const sessionId = id.current;
		// What the server is about to hold: a quick change back is a change again. A refusal takes it back.
		const before = saved.current;
		for (const f of fields) saved.current = { ...saved.current, [f]: patch[f] ?? "" };
		chain.current = chain.current.then(() =>
			updateSession(sessionId, patch).then(
				(next) => setStored(next),
				(error) => failed(sessionId, fields, before, error),
			),
		);
	};

	const flushRef = useRef(flush);
	flushRef.current = flush;
	/** The unsaved change of a series, as the question to ask. True when there is one. */
	const ask = (field?: Field): boolean => {
		const patch = series ? patchOf(dirty.current, live.current, saved.current) : {};
		const at = field && field in patch ? field : (Object.keys(patch)[0] as Field | undefined);
		setAsking(at ?? null);
		return !!at;
	};
	const choose = (reach: "one" | "all") => {
		setAsking(null);
		if (reach === "one" || !series) return flush();
		const text = patchOf(dirty.current, live.current, saved.current);
		dirty.current.clear();
		const fields = Object.keys(text) as Field[];
		if (!fields.length) return;
		const fromSessionId = id.current;
		const before = saved.current;
		for (const f of fields) saved.current = { ...saved.current, [f]: text[f] ?? "" };
		chain.current = chain.current.then(() =>
			patchSeries(series, { fromSessionId, scope: "all", text }).then(
				({ was, changed }) => {
					setStored((s) => ({ ...(s ?? session), ...text }));
					toastRef.current({
						title: t("Changed {n} sessions", { n: changed }),
						icon: "calendar-clock",
						duration: UNDO_WINDOW_MS,
						action: {
							label: t("Undo"),
							onPress: () =>
								void patchSeries(series, { fromSessionId, scope: "all", restore: was }).then(
									() => {
										if (id.current !== fromSessionId) return;
										for (const f of fields) {
											// Typed over since: those words stay, unsaved as they are.
											const typed = live.current[f].trim() !== (text[f] ?? "");
											saved.current = { ...saved.current, [f]: before[f] };
											if (!typed) live.current = { ...live.current, [f]: before[f] };
										}
										setValues(live.current);
										setStored((s) => s && { ...s, ...Object.fromEntries(was?.filter((w) => w.id === fromSessionId).flatMap(({ id: _, ...w }) => Object.entries(w)) ?? []) });
									},
									(error) => showErrorToast(toastRef.current, error, "Couldn't save"),
								),
						},
					});
				},
				(error) => failed(fromSessionId, fields, before, error),
			),
		);
	};
	useEffect(() => {
		id.current = session.id;
		live.current = saved.current = initial(session);
		setValues(live.current);
		dirty.current.clear();
	}, [session.id]);
	useEffect(() => () => flushRef.current(), []);

	return {
		values,
		/** The session as last saved from here; the one passed in until then. */
		session: stored?.id === session.id ? stored : session,
		set(field: Field, text: string) {
			live.current = { ...live.current, [field]: text };
			setValues(live.current);
			dirty.current.add(field);
			setAsking(null);
			if (series) return;
			clearTimeout(timer.current);
			timer.current = setTimeout(flush, SAVE_DELAY_MS);
		},
		/** The field whose change waits for an answer, the menu's place. */
		asking,
		ask,
		choose,
		/** The last title the server holds, for a blur on an emptied title. */
		restoreTitle() {
			live.current = { ...live.current, title: saved.current.title };
			setValues(live.current);
		},
	};
}
