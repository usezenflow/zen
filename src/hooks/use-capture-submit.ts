import { zonedDate, zonedNow, zonedWallClockToUtc } from "@/core";
import { AGENT_TEXT_MAX, type EditFields, type CreateSessionInput, MAX_SITTINGS, type ReaderItem, type ReaderResult, type SessionPreview, type SittingsEdit } from "@/shared";
import { isAxiosError } from "axios";
import * as Haptics from "expo-haptics";
import { type Href, useRouter } from "expo-router";
import { type RefObject, useEffect, useRef, useState } from "react";
import type { BulkCreateItem, BulkCreateItemResult } from "@/api/bulk";
import { editText, readText } from "@/api/nlu";
import { bulkCreateSessions, createSession, listSessionSuggestions, previewSession, previewSessionsBatch, removeBulk, toCreateInput } from "@/api/tasks";
import { useToast } from "@/components/ui/toast";
import { useAskConflict } from "@/hooks/use-ask-conflict";
import { useUserStore } from "@/hooks/use-user-store";
import type { EditMsg } from "@/hooks/use-edit-state";
import { editItem, wordsOf } from "@/lib/capture/edit-item";
import { placedOf } from "@/lib/capture/result";
import { hm } from "@/lib/day-label";
import { fold } from "@/lib/fold";
import { selectOffline, useConnectivity } from "@/lib/connectivity";
import { fallbackItem, nowWC, prepTaskOf, understoodOfItem } from "@/lib/extract/adapt";
import { deadlineOf, fixedStartOf, notBeforeOf, type Understood } from "@/lib/extract/placement";
import { fallbackText } from "@/lib/fallback-toast";
import { format, t, weekdayShort } from "@/lib/i18n";
import { DAY1 } from "@/lib/home/edit";
import { allPlaced, dropped, movesBy, newSittings, nextDays } from "@/lib/home/sittings";
import { reportError } from "@/lib/palette/errors";
import type { SeriesWords } from "@/lib/series";
import { unshort } from "@/zen/lib/nlu/reader/short";
import { TASK_VERB } from "@/zen/lib/nlu/reader/assemble";
import { laterSittings, sittingsIn } from "@/zen/lib/nlu/reader/sittings";
import { emptyState, medianMinutes, merge, type PaletteState, record, seed } from "@/lib/palette/history";
import { buildItems, bulkInChunks, fixedTypeOf, type Line, sittingsOf } from "@/lib/palette/items";
import { paletteDisk } from "@/lib/palette/palette-disk";

/** How the text came in; voice and screenshot change the reader source and the placement. */
export type Via = "voice" | "ocr" | "paste";
/** What the screen is waiting on: the reader, or the photo's text. */
export type Busy = "reading" | "saving" | null;
/** The reader's items, listed to pick from. */
export interface Review {
	items: ReaderItem[];
	/** The one of `items` changed by hand before the text named more: its sittings, and the item as the text says it. */
	kept?: { item: ReaderItem; slots: Slot[]; read: ReaderItem };
}
/** Why nothing was added: the words have no task name, or a photo has no schedule. */
export type Outcome = "unclear" | "none" | "preview" | null;
/** A sitting the server would place for the read item. */
export interface Slot {
	start: Date;
	end: Date;
	/** The student fixed this sitting in its sheet; the server keeps it and places the rest around it. */
	held?: boolean;
	/** The sitting sits elsewhere than before the sheet edit; drawn with a "Moved" tag. */
	moved?: boolean;
	/** The placer left the asked hours: none fit before the deadline. */
	outside?: boolean;
	/** The placer started before the asked earliest day: nothing later fit. */
	early?: boolean;
}
/** One item and where it lands. */
interface Plan {
	item: ReaderItem;
	slots: Slot[];
	/** Clock captured when previewed, reused on confirm so lead/notBefore stay identical; each new plan has its own. */
	at?: Date;
}
/** The plan waiting for its count to be confirmed. */
export interface Confirm extends Plan {
	/** Set once the plan is changed by hand: what the text alone gives. */
	byText?: Plan;
	/** A sitting sheet changed the list; an empty list then means every sitting was removed. */
	edited?: boolean;
}
/** Where a clash pick puts the new item: a typed start and length, and how to put the moved tasks back on Undo. Its presence skips the conflict ask. */
export interface Landing {
	start?: Date;
	minutes?: number;
	undo: () => Promise<unknown>;
}
/** What the capture screen reads from `useCaptureSubmit`. */
export interface CaptureSubmit {
	draft: string;
	draftRef: RefObject<string>;
	setDraft: (text: string) => void;
	busy: Busy;
	setBusy: (busy: Busy) => void;
	failed: boolean;
	setFailed: (failed: boolean) => void;
	review: Review | null;
	confirm: Confirm | null;
	outcome: Outcome;
	setOutcome: (outcome: Outcome) => void;
	sent: RefObject<{ text: string; via?: Via }>;
	submit: (raw: string, via?: Via) => Promise<unknown>;
	/** Sends the whole line again over the plan waiting to be confirmed: words added at its end change that plan, any other change is read afresh. "" when it was taken. */
	resend: (line: string, via: "typed" | "voice") => Promise<EditMsg>;
	/** The same change from a control: its repeat, time or length. */
	change: (words: Partial<SeriesWords>, fields?: EditFields) => Promise<EditMsg>;
	/** Drops the changes made by hand: the plan is what the text says. */
	followText: () => void;
	/** Sends what failed again: the edited plan when there is one, else the words. */
	retry: () => void;
	confirmAll: (chosen: ReaderItem[], at?: Date) => void;
	confirmOne: (landing?: Landing) => void;
	/** Where the server would put each sitting of `item` around the `held` ones, clear of `taken`; nothing is written. */
	peek: (item: ReaderItem, held?: Slot[], taken?: Slot[], at?: Date) => Promise<Slot[]>;
	/** Where the server would put a picked batch in order on one shared snapshot; returns slots or error per input index. */
	peekBatch: (items: ReaderItem[], at?: Date) => Promise<(Slot[] | string)[]>;
	/** Replaces the confirmed item's list: a sitting sheet's Done or a removed sitting. */
	setSittings: (item: ReaderItem, slots: Slot[]) => void;
}

const planOf = ({ item, slots, at }: Plan): Plan => ({ item, slots, at });
const sameTitle = (a: ReaderItem, b: ReaderItem) => a.title.toLowerCase() === b.title.toLowerCase();
/** The text's new plan. One changed by hand stays as it is while the title is the same; the text's waits behind it. */
const textPlan = (c: Confirm | null, plan: Plan): Confirm => (c?.byText && sameTitle(c.item, plan.item) ? { ...c, byText: plan } : plan);

/** Words that open a change to the plan, never a task of its own: "dời sang tối", "thêm 30p", "bắt đầu 10h". */
const CHANGE =
	/^(?:doi|chuyen|sua|them|bot|giam|tang|lui|hoan|day|gia han|keo dai|rut|cat|bo|xoa|huy|tru|nghi|dung|ngung|bat dau|ket thuc|xong|han|deadline|nhac|ghi chu|note|ten|dat ten|khoan|thoi|khong|a khong|sang|qua|den|toi|tu|truoc|sau|moi|hang|lap|tat ca|chia|som|muon|dai|ngan|nhanh|move|push|postpone|make|change|switch|rename|start|end|until|by|add|remove|cancel|delete|skip|shorter|longer|earlier|later|remind|every|repeat)(?![a-z])/;
/** A clock or a length and nothing else: "19h", "30p", "8h tối", "1 tiếng rưỡi". */
const BARE = /^\d{1,3}(?::\d{2}|h\d{0,2})?\s*(?:h|g|p|gio|phut|tieng|am|pm|mins?|minutes?|hours?)?(?: ruoi)?(?: (?:sang|trua|chieu|toi))?$/;
const JOINED = /^\s*(?:[,;]?\s*(?:và|va|rồi|and|then)\s|[;\n])/iu;
/** Whether words added to the line name another task: "và học lý 8h tối", "gọi mẹ". "Khẩn cấp" and "nhanh hơn" do not. */
const namesTask = (added: string) => {
	const said = fold(added.replace(JOINED, "").replace(/^[\s,.;]+/, "")).text;
	return !CHANGE.test(said) && (JOINED.test(added) || TASK_VERB.test(said) || /\d/.test(said));
};
/** What two reads of a line must share for the words between them to be only its name, place or note. */
const whenOf = (i: ReaderItem) =>
	JSON.stringify([i.startsAt, i.deadline, i.notBefore, i.days, i.windows, i.clocks, i.rrule, i.sittingMinutes, i.reminderMinutes, i.inferred.includes("durationMinutes") ? null : i.durationMinutes]);
/** The keys of an edit that say when: they place sittings held before again. */
const says = (f: EditFields) => !!(f.range || f.days || f.windows || f.time !== undefined || f.after !== undefined || f.before !== undefined || f.end !== undefined);
const shiftSlot = (s: Slot, f: NonNullable<EditFields["shift"]>): Slot => {
	const by = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + (f.days ?? 0), d.getHours(), d.getMinutes() + (f.minutes ?? 0));
	return { ...s, start: by(s.start), end: by(s.end), held: true };
};

/** Resolves once the state just set is on screen. The reader and planner run on this thread, so work started sooner would freeze the old frame. */
export const painted = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 0)));

/** Trims and collapses whitespace: spaces and blank lines never count as text. */
export const squash = (text: string): string =>
	text
		.replace(/[ \t ]+/g, " ")
		.replace(/ *\n */g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();

/** One item as the palette's line: wall-clock dates converted back to UTC instants in `tz` for the API. */
const rowOf = (u: Understood, now: Date, tz: string, sittings?: Line["sittings"]): Line => {
	const wall = zonedDate(now, tz);
	const toUtc = (d: Date | undefined) => (d ? zonedWallClockToUtc(d, tz) : undefined);
	const type = u.kind ? fixedTypeOf(u.kind) : undefined;
	const start = toUtc(fixedStartOf(u));
	return {
		title: u.title,
		minutes: u.minutes,
		minutesInferred: u.minutesInferred,
		sittingMinutes: u.sittingMinutes,
		windows: u.windows ?? (u.window ? [u.window] : undefined),
		clocks: u.clocks,
		days: u.days,
		notBefore: toUtc(notBeforeOf(u, wall)),
		location: u.place,
		note: u.note,
		prepFor: u.link,
		rrule: u.rrule,
		planKey: u.planKey,
		reminderMinutes: u.reminders,
		deadline: toUtc(deadlineOf(u, wall)),
		...(type ? { type } : {}),
		...(start ? { start } : {}),
		...(sittings?.length ? { sittings } : {}),
	};
};

/** Fixed items lead, then earliest deadline (including prep-only exam days), then bounded windows/clocks. */
export const fixedFirst = <T extends Pick<ReaderItem, "startsAt"> & Partial<Pick<ReaderItem, "deadline" | "windows" | "clocks" | "days" | "prep">>>(
	items: T[],
): T[] =>
	[...items].sort((a, b) => {
		const fixedDiff = Number(!!b.startsAt) - Number(!!a.startsAt);
		if (fixedDiff) return fixedDiff;
		const dueOf = (x: T) => x.deadline ?? (!x.startsAt && x.prep && x.days?.[0] ? `${x.days[0]} 00:00` : "\uffff");
		const aDue = dueOf(a);
		const bDue = dueOf(b);
		if (aDue !== bDue) return aDue < bDue ? -1 : 1;
		return Number(!!(b.windows?.length || b.clocks?.length)) - Number(!!(a.windows?.length || a.clocks?.length));
	});

/**
 * Save and preview order when a read has an exam with its study items: the other fixed items, then each such exam in
 * turn with its study first, then the rest. The exam's create takes the ids of what was saved before it.
 */
const studyFirst = <T>(list: T[], of: (x: T) => Understood): T[] => {
	const exams = list.map(of).filter((u) => u.kind === "exam" && u.examKey && list.some((x) => of(x) !== u && of(x).examKey === u.examKey));
	if (!exams.length) return list;
	const startOf = (u: Understood) => fixedStartOf(u)?.getTime() ?? 0;
	const keys = [...exams].sort((a, b) => startOf(a) - startOf(b)).map((u) => u.examKey);
	const rank = (u: Understood) => {
		const group = keys.indexOf(u.examKey);
		if (group >= 0) return 1 + 2 * group + Number(u.kind === "exam");
		return fixedStartOf(u) ? 0 : 1 + 2 * keys.length;
	};
	return [...list].sort((a, b) => rank(of(a)) - rank(of(b)));
};

/** Sends one at a time when a read has exam study, so each exam's create carries the ids of its study just saved. */
const sendLinked = (ownerOf: Map<BulkCreateItem, Understood>) => {
	const study = new Map<string, string[]>();
	return async (chunk: BulkCreateItem[]): Promise<{ results: BulkCreateItemResult[] }> => {
		if (![...ownerOf.values()].some((u) => u.examKey)) return bulkCreateSessions({ items: chunk });
		const results: BulkCreateItemResult[] = [];
		for (const [index, item] of chunk.entries()) {
			const u = ownerOf.get(item)!;
			const prepIds = u.kind === "exam" && u.examKey ? study.get(u.examKey) : undefined;
			const [r] = (await bulkCreateSessions({ items: [prepIds ? ({ ...item, prepIds } as BulkCreateItem) : item] })).results;
			if (u.kind !== "exam" && u.examKey && r.status === "CREATED") study.set(u.examKey, [...(study.get(u.examKey) ?? []), ...(r.createdIds ?? [r.id])]);
			results.push({ ...r, index });
		}
		return { results };
	};
};

/** Turns a server preview reply into wall-clock `Slot[]`, preserving `held`, `outside` and `early`. */
const slotsFromPreview = (preview: SessionPreview, tz: string, kept = new Set<number>()): Slot[] =>
	preview.slots
		.map((s) => ({
			start: zonedDate(s.start, tz),
			end: zonedDate(new Date(Date.parse(s.start) + s.durationMinutes * 60_000), tz),
			...(kept.has(Date.parse(s.start)) ? { held: true } : {}),
			...(preview.outside ? { outside: true } : {}),
			...(preview.early ? { early: true } : {}),
		}))
		.sort((a, b) => +a.start - +b.start);

/** The local days the sittings are on, in order. */
const daysIn = (slots: Slot[]) => [...new Set(slots.map((s) => format(s.start, "yyyy-MM-dd")))].sort();
const minutesIn = (slots: Slot[]) => slots.reduce((n, s) => n + (+s.end - +s.start) / 60_000, 0);

/** The first failed item's title and reason, else the plain line. */
const whyNot = (results: BulkCreateItemResult[], items: BulkCreateItem[], extra?: { title: string; message: string }): string => {
	const bad = results.find((r): r is Extract<BulkCreateItemResult, { status: "ERROR" }> => r.status === "ERROR");
	if (bad) {
		const title = items[bad.index]?.title;
		return title ? `${title}. ${t(bad.message)}` : t(bad.message);
	}
	if (extra) return `${extra.title}. ${extra.message}`;
	return t("Couldn't add that task");
};

/** A repeat with sittings set by hand no longer follows its rule: each listed sitting is its own row, pinned where it was shown. */
const pinned = (line: Line, slots: Slot[], tz: string): Line[] =>
	sittingsOf(slots, tz).map((s, i) => ({
		...line,
		start: new Date(s.start),
		minutes: s.durationMinutes,
		minutesInferred: false,
		deadline: zonedWallClockToUtc(new Date(new Date(slots[i].end).setHours(23, 59, 0, 0)), tz),
		rrule: undefined,
		planKey: undefined,
		notBefore: undefined,
		windows: undefined,
		clocks: undefined,
		days: undefined,
		sittingMinutes: undefined,
	}));

/** Keeps previewed sittings only when the server accepts them: one-off, within `MAX_SITTINGS`, and not already past. */
const heldSittings = (u: Understood, slots: Slot[] | undefined, now: Date, tz: string): Line["sittings"] => {
	if (!slots?.length || u.rrule) return undefined;
	const sittings = sittingsOf(slots, tz);
	if (sittings.length > MAX_SITTINGS) return undefined;
	const sorted = [...sittings].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
	return Date.parse(sorted[0].start) >= now.getTime() ? sittings : undefined;
};

/** The capture draft and a send: read the text, then place the items, or hold them while offline. */
export function useCaptureSubmit({ tz, setTyping }: { tz: string; setTyping: (typing: boolean) => void }): CaptureSubmit {
	const router = useRouter();
	const { toast } = useToast();
	const user = useUserStore((s) => s.user);
	const userId = user?.id;
	const offline = useConnectivity(selectOffline);
	const askConflict = useAskConflict();

	const [draft, setDraftState] = useState("");
	const draftRef = useRef("");
	const setDraft = (value: string) => {
		draftRef.current = value;
		setDraftState(value);
	};

	const [review, setReview] = useState<Review | null>(null);
	const [confirm, setConfirm] = useState<Confirm | null>(null);
	const [outcome, setOutcome] = useState<Outcome>(null);

	const [busy, setBusy] = useState<Busy>(null);
	const [failed, setFailed] = useState(false);

	const [held, setHeld] = useState(false);
	const [palette, setPalette] = useState<PaletteState>(emptyState);

	// The last text sent, kept for "Try again" and for a resend after the network returns.
	const sent = useRef<{ text: string; via?: Via }>({ text: "" });

	// Local copy first; a first launch learns from existing sessions, then merges the server backup.
	useEffect(() => {
		if (!userId) return;
		let state = paletteDisk.load(userId);
		setPalette(state);
		const empty = !Object.keys(state.titles).length;
		void (async () => {
			try {
				if (empty) state = merge(state, seed(await listSessionSuggestions("", 50), Date.now()));
			} catch {
				// Offline: the local copy still works.
			}
			// A task saved while this ran is already in the palette on screen.
			setPalette((now) => {
				const next = merge(now, state);
				paletteDisk.save(userId, next);
				return next;
			});
		})();
	}, [userId]);

	const fail = () => {
		setBusy(null);
		setConfirm(null); // the plan no longer matches the line that failed
		setFailed(true);
	};

	/** Puts the tasks a clash pick moved back where they were; says so when it cannot. */
	const putBack = async (landing?: Landing) => {
		await landing?.undo().catch((e) => {
			reportError("add", e);
			toast({ title: t("Partly saved"), description: t("Check these sessions in your calendar"), variant: "destructive" });
		});
	};

	const placing = useRef(false);
	const placeAdds = async (list: Understood[], kept?: (Slot[] | undefined)[], landing?: Landing, at?: Date) => {
		// Two taps in one frame both get here: the second would save everything twice.
		if (placing.current) return;
		placing.current = true;
		// Hold the saving screen while placing, so the typing box never flashes back.
		setTyping(false);
		setFailed(false);
		setBusy("saving");
		try {
			await painted();
			const now = at ?? new Date();
			// A prep-only exam has no time to pin: only its plan is saved.
			const prepOnly = list.filter((u) => u.prep && !fixedStartOf(u));
			const timed = studyFirst(list.filter((u) => !prepOnly.includes(u)), (u) => u);
			// `owners[i]` is what row `i` was made from: a repeat set by hand has a row per sitting.
			const owners: Understood[] = [];
			const rows = timed.flatMap((u): Line[] => {
				const slots = kept?.[list.indexOf(u)];
				if (slots?.length && (u.rrule || (slots.length > 1 && fixedStartOf(u)))) {
					owners.push(...slots.map(() => u));
					return pinned(rowOf(u, now, tz), slots, tz);
				}
				owners.push(u);
				const sittings = heldSittings(u, slots, new Date(), tz);
				const keptMinutes = sittings?.reduce((n, s) => n + s.durationMinutes, 0) ?? 0;
				return [{
					...rowOf(u, now, tz, sittings),
					// Preview may cut a guessed duration to fit the deadline; keep the saved work equal to the held sittings.
					...(keptMinutes > 0 && u.minutes != null && keptMinutes < u.minutes && u.minutesInferred ? { minutes: keptMinutes } : {}),
					...(landing?.start ? { start: landing.start, minutes: landing.minutes } : {}),
				}];
			});
			const built = buildItems(rows, now, (title) => medianMinutes(palette, title));
			const sending = built.items.map((item, i) => (owners[i].reader ? { ...item, reader: owners[i].reader } : item));
			const results = await bulkInChunks(sending, sendLinked(new Map(sending.map((item, i) => [item, owners[i]]))));
			const placed = placedOf(built.items, results);
			const created = placed.filter((p) => p.id);
			let bad = results.filter((r) => r.status === "ERROR").length;
			// Each exam's prep task follows the exam, tied to it; a failed one keeps the exam.
			const preps = owners.flatMap((u, i) => {
				const r = results.find((x) => x.index === i);
				const task =
					u.prep && r?.status === "CREATED" && r.scheduledStartTime
						? prepTaskOf(u.prep, { start: new Date(r.scheduledStartTime), examId: r.id }, now, tz)
						: undefined;
				return task ? [task] : [];
			});
			for (const u of prepOnly) {
				const task = u.days?.[0] && u.prep ? prepTaskOf(u.prep, { day: u.days[0] }, now, tz) : undefined;
				if (task) preps.push(task);
			}
			const madeIds: string[] = [];
			let prepErr: { title: string; message: string } | undefined;
			for (const task of preps) {
				try {
					madeIds.push((await createSession(task)).id);
				} catch (e) {
					bad++;
					prepErr ??= { title: task.title, message: reportError("add", e) };
				}
			}
			if (!created.length && !madeIds.length) {
				if (bad) toast({ title: t("{n} not added", { n: bad }), description: whyNot(results, built.items, prepErr), variant: "destructive" });
				await putBack(landing);
				return fail();
			}
			if (userId) {
				const next = structuredClone(palette);
				// A split task is one line: learn its whole length once, not per sitting.
				for (const p of new Map(created.map((p) => [owners[p.index], p])).values()) record(next, { title: p.title, durationMinutes: p.minutes }, Date.now());
				paletteDisk.save(userId, next);
				setPalette(next);
			}
			const ids = [...created.flatMap((p) => p.ids), ...madeIds].map((id) => ({ kind: "session" as const, id }));
			const action = {
				label: t("Undo"),
				onPress: () =>
					void removeBulk(ids)
						.then(() => landing?.undo())
						.catch((e) => toast({ title: t("Request failed"), description: reportError("add", e), variant: "destructive" })),
			};
			// A conflict asks in its own toast; otherwise the plain one tells what was added.
			if (landing || !(await askConflict(ids.map((i) => i.id)))) {
				const at = created.flatMap((p) => (p.start ? [p.start] : [])).sort((a, b) => +a - +b)[0];
				const items = created.map((p) => ({ ...built.items[p.index], outside: p.outside, early: p.early, start: p.start }));
				const fell = fallbackText(items);
				const hit = created.find((p) => p.outside || p.early);
				if (fell && hit?.id && hit.start)
					toast({
						title: fell.title,
						description: fell.description,
						variant: "warning",
						actions: [
							{ label: t("Change"), onPress: () => router.navigate({ pathname: "/(app)", params: { date: hit.start!.toISOString(), edit: hit.id! } } as Href) },
							action,
						],
					});
				else if (created.length)
					toast({
						title:
							list.length > 1
								? t("Added {n} tasks", { n: created.length })
								: created.length > 1
									? t("Added {n} sessions", { n: created.length })
									: t("Added {title}", { title: items[0].title }),
						// The day and time of the one task; none when it has no start.
						description: at ? `${weekdayShort(at)} ${format(at, "d/M")} ${hm(at)}` : undefined,
						action,
					});
			}
			if (bad) toast({ title: t("{n} not added", { n: bad }), description: whyNot(results, built.items, prepErr), variant: "destructive" });
			void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
			// Show the earliest new task: a far due date otherwise leaves it off screen.
			const first = created.flatMap((p) => (p.start ? [p] : [])).sort((a, b) => +a.start! - +b.start!)[0];
			if (first) router.dismissTo({ pathname: "/(app)", params: { date: first.start!.toISOString(), flash: first.id! } } as Href);
			else router.back();
			setFailed(false);
			setBusy(null);
			setDraft("");
		} catch (e) {
			toast({ title: t("Request failed"), description: reportError("add", e), variant: "destructive" });
			await putBack(landing);
			fail();
		} finally {
			placing.current = false;
		}
	};

	// The server reads the text. Offline, it waits in the box and goes out when the network is back.
	const reading = useRef(false);
	// The plan last sent to be saved, so a failed save goes back to it with its edits.
	const tried = useRef<Confirm | null>(null);
	/** The plans the line went through, shortest text first: an edit taken off its end goes back to the one before. */
	const trail = useRef<{ text: string; plan: Confirm }[]>([]);
	const submit = async (raw: string, via?: Via, joins?: { plan: Confirm; title: string }) => {
		const body = squash(raw);
		// The ref: two taps in one frame both see `busy` unset.
		if (!body || busy || reading.current) return;
		if (body.length > AGENT_TEXT_MAX) return toast({ title: t("Too long. Trim to {count} characters.", { count: AGENT_TEXT_MAX }) });
		setFailed(false);
		setOutcome(null);
		setDraft(body);
		sent.current = { text: body, via };
		tried.current = null;
		if (offline) return setHeld(true);
		setHeld(false);
		setBusy("reading");
		reading.current = true;
		try {
			await painted();
			return await readAndPlace(body, via, joins);
		} finally {
			reading.current = false;
		}
	};

	/** The read of `body` and the preview of what it found; ends in the review, the confirm screen or a reason. */
	const readAndPlace = async (body: string, via?: Via, joins?: { plan: Confirm; title: string }) => {
		let res: ReaderResult;
		// "viết luận sáng mai, thêm 1 buổi tối nay": the task is read first, then the sessions join it.
		const cut = via === "ocr" ? undefined : laterSittings(body);
		let more: SittingsEdit[] | undefined;
		try {
			if (cut) {
				const { sittings, ...own } = await editText({ text: cut[1], source: via ?? "typed", ref: nowWC(zonedNow(tz)) });
				if (!Object.keys(own).length) more = sittings;
			}
			res = await readText({
				text: cut && more ? cut[0] : body,
				source: via ?? (body.includes("\n") || body.length > 140 ? "paste" : "typed"),
				ref: nowWC(zonedNow(tz)),
			});
		} catch (e) {
			if (selectOffline(useConnectivity.getState())) {
				setBusy(null);
				setConfirm(null);
				return setHeld(true);
			}
			toast({ title: t("Request failed"), description: reportError("add", e), variant: "destructive" });
			return fail();
		}
		// Each item carries its capture and place, so a save tells the server what the student kept.
		const { captureId } = res;
		if (captureId) res = { ...res, items: res.items.map((item, index) => ({ ...item, reader: { captureId, index } })) };
		if (via === "ocr") {
			setBusy(null);
			return res.items.length ? setReview({ items: res.items }) : setOutcome("none");
		}
		// A non-empty read always gives at least one item.
		const items = res.items.length ? res.items : [fallbackItem(body)];
		if (items.every((it) => !it.title.trim())) {
			setBusy(null);
			setConfirm(null); // the reason shows only once the plan it was typed over is gone
			return setOutcome("unclear");
		}
		if (items.length > 1) {
			setBusy(null);
			setConfirm(null);
			// Another task joins the plan: what was changed on it, typed or by hand, comes along.
			const was = joins?.plan ?? confirm;
			const read = was && items.find((i) => i.title.toLowerCase() === (joins?.title ?? was.item.title).toLowerCase());
			if (!was || !read || !(joins || was.byText)) return setReview({ items });
			const byHand = was.byText || was.slots.some((s) => s.held);
			return setReview({ items: items.map((i) => (i === read ? was.item : i)), ...(byHand && { kept: { item: was.item, slots: was.slots, read: was.byText?.item ?? read } }) });
		}
		// The count needs the preview; a failed preview still confirms, without rows.
		const previewAt = new Date();
		const slots = await peek(items[0], [], [], previewAt).catch((e) => {
			// A refused read stops here; any other failure is not "no room", so it asks to retry.
			if (isAxiosError(e) && (e.response?.status === 400 || e.response?.status === 422)) {
				toast({ title: t("Request failed"), description: reportError("add", e), variant: "destructive" });
				return null;
			}
			return undefined;
		});
		if (slots === null) return fail();
		if (slots === undefined) {
			setBusy(null);
			setConfirm(null);
			return setOutcome("preview");
		}
		let plan: Plan = { item: items[0], slots, at: previewAt };
		if (more && slots.length) {
			const made = await resit(plan, more, daysIn(slots), zonedNow(tz)).catch((e) => {
				toast({ title: t("Request failed"), description: reportError("add", e), variant: "destructive" });
				return null;
			});
			if (typeof made === "string") toast({ title: made === "full" ? t("That time doesn't fit") : t("Didn't get that"), description: cut![1], variant: "warning" });
			else if (made) plan = { ...made, at: previewAt };
		}
		setBusy(null);
		setConfirm((c) => textPlan(c, plan));
	};

	type Make = (c: Plan, days: string[], now: Date) => Promise<{ item: ReaderItem; release?: boolean } | Plan | null | EditMsg>;
	/** `from` as `make` changes it, placed by the server; a message when it cannot be, null when nothing changes. */
	const planned = async (from: Plan, make: Make, at: Date): Promise<Plan | null | EditMsg> => {
		const made = await make(from, daysIn(from.slots), zonedNow(tz));
		if (!made || typeof made === "string") return made;
		if ("slots" in made) return made.slots.every((s) => +s.start >= +zonedNow(tz)) ? { ...made, at } : "full";
		const { item, release } = made;
		// Sessions put somewhere by hand or by words stay there; the rest of the work is placed around them.
		const held = item.rrule || release ? [] : from.slots.filter((s) => s.held);
		if (item.startsAt) {
			// One event with sessions added to it: the event changes, the added ones stay.
			const slots = await peek(item, [], [], at);
			return slots.length ? { item, slots: [...slots, ...(from.item.startsAt && from.slots.length > 1 ? held : [])].sort((a, b) => +a.start - +b.start), at } : "full";
		}
		// Less work than the sessions set by hand hold: none of them is dropped unsaid.
		if (held.length && minutesIn(held) > (item.durationMinutes ?? 0)) return "full";
		const slots = await peek(item, held, [], at);
		return slots.length ? { item, slots, at } : "full";
	};

	/** Previews the plan as `make` changes it; the old one stays until the new one has room. With `said` the words change `base` and what the text says, else a control changes the one shown. */
	const remake = async (make: Make, said?: { text: string; via?: Via }, base: Confirm | null = confirm): Promise<EditMsg> => {
		if (!base || busy || reading.current) return "";
		if (offline) return "offline";
		reading.current = true;
		setBusy("reading");
		try {
			await painted();
			const at = new Date();
			const plan = await planned(base, make, at);
			if (typeof plan === "string" && plan) return plan;
			const next = plan || null;
			if (!said) {
				if (!next) return "same";
				setConfirm((c) => c && { ...next, byText: c.byText ?? planOf(c) });
				return "";
			}
			// Behind a plan changed by hand, what the text alone gives takes the words too.
			const text = base.byText ? await planned(base.byText, make, at) : undefined;
			const byText = text && typeof text === "object" ? text : base.byText;
			if (!next && byText === base.byText) return "same";
			sent.current = said;
			setConfirm({ ...(next ? { ...next, edited: base.edited } : base), ...(byText && { byText }) });
			return "";
		} catch (e) {
			if (isAxiosError(e) && e.response?.status === 409) return "full";
			toast({ title: t("Couldn't preview"), description: reportError("add", e), variant: "destructive" });
			return "";
		} finally {
			reading.current = false;
			setBusy(null);
		}
	};
	// The plan of the line sent last, whichever way it changed, and those of the shorter lines it grew from.
	useEffect(() => {
		if (!confirm) return;
		const { text } = sent.current;
		trail.current = [...trail.current.filter((x) => x.text !== text && text.startsWith(x.text)), { text, plan: confirm }];
	}, [confirm]);

	/** The draft with the sessions a line adds or drops: "thêm 1 buổi tối nay" leaves the ones listed where they are. */
	const resit = async (c: Plan, edits: SittingsEdit[], days: string[], now: Date): Promise<Plan | EditMsg> => {
		const { item } = c;
		const like = {
			type: item.startsAt ? item.type : ("TASK" as const),
			title: item.title,
			note: item.note ?? null,
			location: item.location ?? null,
			reminderMinutes: item.reminderMinutes ?? [],
			durationMinutes: item.sittingMinutes ?? minutesIn(c.slots.slice(0, 1)),
			deadline: item.deadline ? zonedWallClockToUtc(new Date(item.deadline.replace(" ", "T")), tz).toISOString() : null,
		};
		const growth = item.rrule ? nextDays(days, days[0]) : undefined;
		let slots = c.slots;
		for (const e of edits) {
			const named = slots.map((s, i) => ({ ...s, id: String(i) }));
			if (e.drop) {
				const ids = dropped(e, named, "0");
				if (!ids.length) return "none";
				slots = slots.filter((_, i) => !ids.includes(String(i))).map((s) => ({ ...s, held: true }));
				if (!slots.length) return "last";
				continue;
			}
			const probes = newSittings(e, like, named, now, tz, growth);
			if (!probes?.length || slots.length + probes.length > MAX_SITTINGS) return "full";
			const { items } = await previewSessionsBatch({ items: probes.map((p) => ({ ...p, taken: sittingsOf(slots, tz) }) as CreateSessionInput) });
			if (!allPlaced(items)) return "full";
			slots = [...slots, ...items.flatMap((x) => slotsFromPreview(x, tz)).map((s) => ({ ...s, held: true }))].sort((a, b) => +a.start - +b.start);
		}
		// A repeat keeps the length of one sitting, a task the length of them all.
		return { item: item.rrule || item.startsAt ? item : { ...item, durationMinutes: minutesIn(slots), inferred: item.inferred.filter((k) => k !== "durationMinutes") }, slots };
	};
	/** `c` with the sittings listed by hand kept: a time or length goes to each of them, a rule leaves out the days that were removed. */
	const byHandOf = (c: Plan, words: SeriesWords, f: EditFields): Plan | undefined => {
		const ruled = words.start || words.until || words.byday || words.skip || words.count !== undefined || words.stop || words.every || f.range || f.days || f.shift?.days || f.title || f.note !== undefined || f.location !== undefined || f.reminders;
		if (!c.item.rrule || !c.item.startsAt || !c.slots.every((s) => s.held) || ruled) return undefined;
		const now = zonedNow(tz);
		const slots = c.slots.map((s): Slot => {
			const day = format(s.start, "yyyy-MM-dd");
			const next = editItem({ ...c.item, rrule: undefined, startsAt: `${day} ${format(s.start, "HH:mm")}`, durationMinutes: minutesIn([s]) }, { scope: "one", stop: false, rest: "" }, f, [day], now);
			if (!next?.startsAt) return s;
			const start = new Date(next.startsAt.replace(" ", "T"));
			return { ...s, start, end: new Date(+start + (next.durationMinutes ?? 60) * 60_000) };
		});
		return { item: editItem(c.item, words, f, daysIn(c.slots), now) ?? c.item, slots };
	};
	const edit = (line: string, said: { text: string; via?: Via }, via: "typed" | "voice", base: Confirm) =>
		remake(async (c, days, now) => {
			const { words, days: picked } = wordsOf(line, c.item, days, now);
			const asked = words.stop ? undefined : sittingsIn(unshort(line))?.said;
			// "thêm 2 buổi" on a repeat is its count; a repeat's rule can say that, not "thêm 1 buổi tối nay".
			if (asked?.every((s) => !s.weak) && (!c.item.rrule || asked.some((s) => s.text || s.here || s.daily))) {
				const { sittings, ...own } = await editText({ text: line, source: via, title: c.item.title, note: c.item.note ?? null, ref: nowWC(now) });
				if (sittings && !Object.keys(own).length) return resit(c, sittings, days, now);
				if (!words.skip) return "unclear";
			}
			const read = words.rest ? await editText({ text: words.rest, source: via, title: c.item.title, note: c.item.note ?? null, ref: nowWC(now) }) : {};
			// "và học lý 8h tối" names a second task: its time is not a change to the first. "buổi tối" and "muộn hơn" are all change.
			if (words.rest && !read.shift && !CHANGE.test(fold(words.rest).text) && !BARE.test(fold(words.rest).text)) {
				const before = said.text.slice(0, -line.length), task = laterSittings(before)?.[0];
				const { items } = await readText({ text: (task ? `${task}, ` : before) + words.rest, source: via, ref: nowWC(now) });
				const titles = new Set(items.map((i) => i.title.toLowerCase()));
				if (titles.size > 1 && !(Object.keys(read).length && titles.has(words.rest.toLowerCase()))) return "unclear";
			}
			let fields: EditFields = picked ? { ...read, days: picked } : read;
			const moves = c.item.rrule && fields.range && days[0] ? movesBy(words, fields, days[0]) : undefined;
			if (moves !== undefined) {
				// "dời sang mai", "sang tuần sau": the whole repeat moves, no day of it is dropped.
				if (moves < 0 && days[0] <= format(now, "yyyy-MM-dd")) return "full";
				const { range: _, ...rest } = fields;
				if (!moves && !Object.keys(rest).length) return null;
				fields = { ...rest, ...(moves && { shift: { days: moves } }) };
			}
			const { item } = c, fixed = !!item.startsAt && !item.rrule;
			if (!Object.keys(fields).length && words.scope === "one" && !words.stop) return "unclear";
			// One event has no last day and no count; a task with no deadline has none to extend.
			if ((fixed && !words.byday && !words.every && (words.until || words.count !== undefined || words.stop)) || (fields.deadlineDays !== undefined && !item.deadline)) return "unclear";
			const { shift } = fields;
			if (shift && !item.startsAt) {
				if (item.rrule && shift.minutes && c.slots[0]) {
					// A nightly task the server places: later than where it is now is a clock.
					const at = c.slots[0].start.getHours() * 60 + c.slots[0].start.getMinutes() + shift.minutes;
					const next = at >= 0 && at < DAY1 ? editItem(item, words, { ...fields, shift: undefined, time: at }, days, now) : null;
					return next ? { item: next } : "full";
				}
				if (!item.rrule) {
					const next = editItem(item, words, fields, days, now) ?? item;
					const slots = c.slots.map((s) => shiftSlot(s, shift));
					const due = next.deadline && new Date(next.deadline.replace(" ", "T"));
					return due && slots.some((s) => s.end > due) ? "full" : { item: next, slots };
				}
			}
			const byHand = byHandOf(c, words, fields);
			if (byHand) return byHand;
			const next = editItem(item, words, fields, days, now);
			if (!next) return null;
			if (fixed && next.startsAt && says(fields) && new Date(next.startsAt.replace(" ", "T")) < now && new Date(item.startsAt!.replace(" ", "T")) >= now) return "full";
			return { item: next, release: says(fields) && c.slots.every((s) => s.held) };
		}, said, base);
	/** Words no edit reads: more of the task's name or place, or another task. Anything else leaves the plan as it is. */
	const grow = async (added: string, said: { text: string; via?: Via }, from: { text: string; plan: Confirm }): Promise<EditMsg> => {
		const source = said.via ?? "typed", ref = nowWC(zonedNow(tz));
		if (CHANGE.test(fold(added.replace(/^[\s,.;]+/, "")).text)) return "unclear";
		const [old, now] = await Promise.all([from.text, said.text].map((text) => readText({ text, source, ref })));
		const [was] = old.items, [is] = now.items;
		// "t2 19h, t4 20h" reads as more rows of the same task: that is a change nobody can say yet, not a second task.
		if (was && now.items.length > old.items.length && namesTask(added) && now.items.some((i) => !old.items.some((o) => sameTitle(o, i)))) {
			await submit(said.text, said.via, { plan: from.plan, title: was.title });
			return "";
		}
		if (!was || !is || now.items.length !== 1 || old.items.length !== 1 || whenOf(was) !== whenOf(is)) return "unclear";
		const more = { ...(is.title !== was.title && { title: is.title }), ...(is.location !== was.location && { location: is.location }), ...(is.note !== was.note && { note: is.note }) };
		if (!Object.keys(more).length) return "unclear";
		return remake(async (c) => ({ ...c, item: { ...c.item, ...more } }), said, from.plan);
	};
	const resend = async (line: string, via: "typed" | "voice"): Promise<EditMsg> => {
		const body = squash(line);
		if (!body || body === sent.current.text) return "";
		if (offline) return "offline";
		const said = { text: body, via: via === "voice" ? via : undefined };
		const back = confirm && trail.current.find((x) => x.text === body);
		if (back) {
			sent.current = said;
			setConfirm(back.plan);
			return "";
		}
		// Only whole words: "6:3" grown to "6:30" is a new line.
		const from = confirm && trail.current.filter((x) => body.startsWith(x.text) && /^[\s,.;]+\S/.test(body.slice(x.text.length))).at(-1);
		if (from) {
			const added = body.slice(from.text.length);
			const msg = await edit(added.replace(/^[\s,.;]+/, ""), said, via, from.plan);
			if (msg === "same") {
				sent.current = said; // the plan already says it
				setConfirm({ ...from.plan });
			}
			return msg === "unclear" ? grow(added, said, from) : msg;
		}
		await submit(body, said.via);
		return "";
	};
	const change = (words: Partial<SeriesWords>, fields: EditFields = {}) =>
		remake(async (c, days, now) => {
			const item = editItem(c.item, { scope: "following", stop: false, rest: "", ...words }, fields, days, now);
			return item && { item };
		});

	/** Builds the server create input for one read item at `now`. */
	const inputFor = (item: ReaderItem, now: Date, keep: Line["sittings"] = []): CreateSessionInput => {
		const u = understoodOfItem(item, tz);
		const plan = u.prep && !fixedStartOf(u) && u.days?.[0] ? prepTaskOf(u.prep, { day: u.days[0] }, now, tz) : undefined;
		return plan ?? toCreateInput(buildItems([rowOf(u, now, tz, keep)], now, (title) => medianMinutes(palette, title)).items[0]);
	};

	// Where the server would put each sitting of `item`; nothing is written.
	const peek = async (item: ReaderItem, held: Slot[] = [], taken: Slot[] = [], at?: Date): Promise<Slot[]> => {
		const now = at ?? new Date();
		const keep = sittingsOf(held, tz);
		const input = inputFor(item, now, keep);
		const preview = await previewSession(taken.length ? ({ ...input, taken: sittingsOf(taken, tz) } as typeof input) : input);
		return slotsFromPreview(preview, tz, new Set(keep.map((k) => Date.parse(k.start))));
	};

	// Where the server would put a picked batch on one shared snapshot, matching `placeAdds` order.
	const peekBatch = async (items: ReaderItem[], at?: Date): Promise<(Slot[] | string)[]> => {
		const now = at ?? new Date();
		const ordered = fixedFirst(items.map((item, index) => ({ item, index, ...item })));
		const placedFirst = ordered.filter(({ item }) => {
			const u = understoodOfItem(item, tz);
			return !(u.prep && !fixedStartOf(u));
		});
		const prepOnly = ordered.filter((x) => !placedFirst.includes(x));
		const read = new Map(placedFirst.map((x) => [x, understoodOfItem(x.item, tz)]));
		const timed = studyFirst(placedFirst, (x) => read.get(x)!);
		const batchInputs: CreateSessionInput[] = [];
		const owners: (number | null)[] = [];
		for (const entry of timed) {
			const kept = keptOf(entry.item);
			const inputs =
				kept && (entry.item.rrule || entry.item.startsAt)
					? buildItems(pinned(rowOf(understoodOfItem(entry.item, tz), now, tz), kept, tz), now).items.map(toCreateInput)
					: [inputFor(entry.item, now, sittingsOf(kept ?? [], tz))];
			batchInputs.push(...inputs);
			owners.push(...inputs.map(() => entry.index));
		}
		for (const entry of timed) {
			const u = understoodOfItem(entry.item, tz);
			const start = fixedStartOf(u);
			const prep = u.prep && start ? prepTaskOf(u.prep, { start: zonedWallClockToUtc(start, tz), examId: "preview" }, now, tz) : undefined;
			if (prep) {
				const { prepForSessionId: _, ...rest } = prep;
				batchInputs.push(rest);
				owners.push(null);
			}
		}
		for (const entry of prepOnly) {
			batchInputs.push(inputFor(entry.item, now));
			owners.push(entry.index);
		}
		const out: (Slot[] | string)[] = Array(items.length);
		try {
			const { items: results } = await previewSessionsBatch({ items: batchInputs });
			results.forEach((res, i) => {
				const owner = owners[i];
				if (owner === null) return;
				const before = out[owner];
				if (typeof before === "string") return;
				out[owner] = res.error ? t(res.error) : [...(before ?? []), ...slotsFromPreview(res, tz)];
			});
			return out;
		} catch (e) {
			if (!isAxiosError(e) || (e.response?.status !== 400 && e.response?.status !== 422)) {
				const msg = reportError("add", e);
				return items.map(() => msg);
			}
			const taken: Slot[] = [];
			for (const entry of [...timed, ...prepOnly]) {
				const kept = keptOf(entry.item);
				out[entry.index] = await (kept && (entry.item.rrule || entry.item.startsAt) ? Promise.resolve(kept) : peek(entry.item, kept, taken, now)).then(
					(slots) => (taken.push(...slots), slots),
					(err) => reportError("add", err),
				);
			}
			return out;
		}
	};

	useEffect(() => {
		if (held && !offline) void submit(draftRef.current, sent.current.via);
	}, [held, offline]);

	const retry = () => {
		if (!tried.current) return void submit(sent.current.text, sent.current.via);
		setFailed(false);
		setConfirm(tried.current);
	};
	const confirmOne = (landing?: Landing) => {
		if (!confirm) return;
		tried.current = confirm;
		setConfirm(null);
		// Once a sitting is edited every listed one goes as held, so the saved rows match the list.
		void placeAdds([understoodOfItem(confirm.item, tz)], confirm.slots.some((s) => s.held) ? [confirm.slots] : undefined, landing, confirm.at);
	};

	const setSittings = (item: ReaderItem, slots: Slot[]) => setConfirm((c) => c && { ...c, item, slots, edited: true, byText: c.byText ?? planOf(c) });
	const followText = () => {
		setConfirm((c) => c?.byText ?? c);
		setReview((r) => (r?.kept ? { items: r.items.map((i) => (i === r.kept?.item ? r.kept.read : i)) } : r));
	};
	/** The sittings a listed item was given by hand. */
	const keptOf = (item: ReaderItem) => (review?.kept?.item === item && review.kept.slots.some((s) => s.held) ? review.kept.slots : undefined);

	// Saved in the order the preview placed them, at the same reference clock, as normal proposals.
	const confirmAll = (chosen: ReaderItem[], at?: Date) => {
		setReview(null);
		if (!chosen.length) return;
		void placeAdds(
			fixedFirst(chosen).map((item) => understoodOfItem(item, tz)),
			fixedFirst(chosen).map(keptOf),
			undefined,
			at,
		);
	};

	return {
		draft,
		draftRef,
		setDraft,
		busy,
		setBusy,
		failed,
		setFailed,
		review,
		confirm,
		outcome,
		setOutcome,
		sent,
		submit,
		resend,
		change,
		followText,
		retry,
		confirmAll,
		confirmOne,
		peek,
		peekBatch,
		setSittings,
	};
}
