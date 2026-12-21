import type { Session, UpdateSessionInput } from "@/shared";
import { useEffect, useRef, useState } from "react";
import { updateSession } from "@/api/tasks";
import { useToast } from "@/components/ui/toast";
import { noteText } from "@/lib/home/edit-note";
import { showErrorToast } from "@/lib/task-toasts";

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

/** Title, place and note of one session, saved 200 ms after the last keystroke, in order, and on unmount. */
export function useFieldSave(session: Session) {
	const { toast } = useToast();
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

	const flush = () => {
		clearTimeout(timer.current);
		const patch = patchOf(dirty.current, live.current, saved.current);
		dirty.current.clear();
		const fields = Object.keys(patch) as Field[];
		if (!fields.length) return;
		const sessionId = id.current;
		chain.current = chain.current.then(() =>
			updateSession(sessionId, patch).then(
				(next) => {
					setStored(next);
					for (const f of fields) saved.current = { ...saved.current, [f]: patch[f] ?? "" };
				},
				(error) => {
					showErrorToast(toastRef.current, error, "Couldn't save");
					for (const f of fields) dirty.current.add(f);
				},
			),
		);
	};

	const flushRef = useRef(flush);
	flushRef.current = flush;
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
			clearTimeout(timer.current);
			timer.current = setTimeout(flush, SAVE_DELAY_MS);
		},
		/** The last title the server holds, for a blur on an emptied title. */
		restoreTitle() {
			live.current = { ...live.current, title: saved.current.title };
			setValues(live.current);
		},
	};
}
