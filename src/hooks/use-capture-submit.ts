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
import { selectOffline, useConnectivity } from "@/lib/connectivity";
import { fallbackItem, nowWC, prepTaskOf, understoodOfItem } from "@/lib/extract/adapt";
import { deadlineOf, fixedStartOf, notBeforeOf, type Understood } from "@/lib/extract/placement";
import { fallbackText } from "@/lib/fallback-toast";
import { format, t, weekdayShort } from "@/lib/i18n";
import { allPlaced, dropped, newSittings, nextDays } from "@/lib/home/sittings";
import { reportError } from "@/lib/palette/errors";
import type { SeriesWords } from "@/lib/series";
import { unshort } from "@/zen/lib/nlu/reader/short";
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
			paletteDisk.save(userId, state);
			setPalette(state);
		})();
	}, [userId]);

	const fail = () => {
		setBusy(null);
		setConfirm(null); // the plan no longer matches the line that failed
		setFailed(true);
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
			const timed = list.filter((u) => !prepOnly.includes(u));
			// `owners[i]` is what row `i` was made from: a repeat set by hand has a row per sitting.
			const owners: Understood[] = [];
			const rows = timed.flatMap((u): Line[] => {
				const slots = kept?.[list.indexOf(u)];
				if (u.rrule && slots?.length) {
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
			const results = await bulkInChunks(
				built.items.map((item, i) => (owners[i].reader ? { ...item, reader: owners[i].reader } : item)),
				(items) => bulkCreateSessions({ items }),
			);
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
				await landing?.undo().catch(() => {});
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
			await landing?.undo().catch(() => {});
			fail();
		} finally {
			placing.current = false;
		}
	};

	// The server reads the text. Offline, it waits in the box and goes out when the network is back.
	const reading = useRef(false);
	// The plan last sent to be saved, so a failed save goes back to it with its edits.
	const tried = useRef<Confirm | null>(null);
	const submit = async (raw: string, via?: Via) => {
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
			return await readAndPlace(body, via);
		} finally {
			reading.current = false;
		}
	};

	/** The read of `body` and the preview of what it found; ends in the review, the confirm screen or a reason. */
	const readAndPlace = async (body: string, via?: Via) => {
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
			const read = confirm?.byText && items.find((i) => sameTitle(i, confirm.item));
			if (!confirm || !read) return setReview({ items });
			return setReview({ items: items.map((i) => (i === read ? confirm.item : i)), kept: { item: confirm.item, slots: confirm.slots, read } });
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

	/** Previews the confirmed item as `make` changes it; the old plan stays until the new one has room. With `said` the text changes its own plan, else a control changes the one shown. */
	const remake = async (make: (c: Plan, days: string[], now: Date) => Promise<ReaderItem | Plan | null | EditMsg>, said?: { text: string; via?: Via }): Promise<EditMsg> => {
		if (!confirm || busy || reading.current) return "";
		if (offline) return "offline";
		reading.current = true;
		setBusy("reading");
		try {
			await painted();
			const at = new Date();
			const from = said ? (confirm.byText ?? confirm) : confirm;
			const days = daysIn(from.slots);
			const made = await make(from, days, zonedNow(tz));
			if (typeof made === "string") return made;
			if (!made) return "same";
			let plan: Plan;
			if ("slots" in made) plan = { ...made, at };
			else {
				// Sessions the text added stay where they were put; the rest of the work is placed around them.
				const kept = said && !made.rrule ? from.slots.filter((s) => s.held) : [];
				const slots = await peek(made, minutesIn(kept) <= (made.durationMinutes ?? 0) ? kept : [], [], at);
				if (!slots.length) return "full";
				plan = { item: made, slots, at };
			}
			setConfirm((c) => c && (said ? textPlan(c, plan) : { ...plan, byText: c.byText ?? planOf(c) }));
			if (said) sent.current = said;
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
	/** The draft with the sessions a line adds or drops: "thêm 1 buổi tối nay" leaves the ones listed where they are. */
	const resit = async (c: Plan, edits: SittingsEdit[], days: string[], now: Date): Promise<Plan | EditMsg> => {
		const { item } = c;
		if (item.startsAt && !item.rrule) return "unclear"; // one fixed event has no list of sessions to join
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
		return { item: item.rrule ? item : { ...item, durationMinutes: minutesIn(slots), inferred: item.inferred.filter((k) => k !== "durationMinutes") }, slots };
	};
	const edit = (line: string, said: { text: string; via?: Via }, via: "typed" | "voice") =>
		remake(async (c, days, now) => {
			const asked = sittingsIn(unshort(line))?.said;
			// "thêm 2 buổi" on a repeat is its count; a repeat's rule can say that, not "thêm 1 buổi tối nay".
			if (asked?.every((s) => !s.weak) && (!c.item.rrule || asked.some((s) => s.text || s.here || s.daily))) {
				const { sittings, ...own } = await editText({ text: line, source: via, title: c.item.title, ref: nowWC(now) });
				return sittings && !Object.keys(own).length ? resit(c, sittings, days, now) : "unclear";
			}
			const { words, days: picked } = wordsOf(line, c.item, days, now);
			const read = words.rest ? await editText({ text: words.rest, source: via, title: c.item.title, ref: nowWC(now) }) : {};
			// "và học lý 8h tối" names a second task: its time is not a change to the first. "buổi tối" and "muộn hơn" are all change.
			if (words.rest && !read.shift) {
				const before = said.text.slice(0, -line.length), task = laterSittings(before)?.[0];
				const { items } = await readText({ text: (task ? `${task}, ` : before) + words.rest, source: via, ref: nowWC(now) });
				const titles = new Set(items.map((i) => i.title.toLowerCase()));
				if (titles.size > 1 && !(Object.keys(read).length && titles.has(words.rest.toLowerCase()))) return "unclear";
			}
			const fields: EditFields = picked ? { ...read, days: picked } : read;
			if (!Object.keys(fields).length && words.scope === "one" && !words.stop) return "unclear";
			return editItem(c.item, words, fields, days, now);
		}, said);
	const resend = async (line: string, via: "typed" | "voice"): Promise<EditMsg> => {
		const body = squash(line);
		if (!body || body === sent.current.text) return "";
		if (offline) return "offline";
		const added = body.startsWith(sent.current.text) ? body.slice(sent.current.text.length) : "";
		// Only whole words: "6:3" grown to "6:30" is a new line.
		if (/^[\s,.;]+\S/.test(added)) {
			const said = { text: body, via: via === "voice" ? via : undefined };
			const msg = await edit(added.replace(/^[\s,.;]+/, ""), said, via);
			if (msg === "same") sent.current = said; // the plan already says it
			if (msg !== "unclear") return msg;
		}
		await submit(body, via === "voice" ? via : undefined);
		return "";
	};
	const change = (words: Partial<SeriesWords>, fields: EditFields = {}) =>
		remake(async (c, days, now) => editItem(c.item, { scope: "following", stop: false, rest: "", ...words }, fields, days, now));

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
		const timed = ordered.filter(({ item }) => {
			const u = understoodOfItem(item, tz);
			return !(u.prep && !fixedStartOf(u));
		});
		const prepOnly = ordered.filter((x) => !timed.includes(x));
		const batchInputs: CreateSessionInput[] = [];
		const owners: (number | null)[] = [];
		for (const entry of timed) {
			const kept = keptOf(entry.item);
			const inputs =
				kept && entry.item.rrule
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
				out[entry.index] = await (kept && entry.item.rrule ? Promise.resolve(kept) : peek(entry.item, kept, taken, now)).then(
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
