import { zonedDate, zonedNow, zonedWallClockToUtc } from "@/core";
import type { ReaderItem, ReaderWindow, Session } from "@/shared";
import { SLOT_MINUTES } from "@/shared";
import { isAxiosError } from "axios";
import { addMinutes, format } from "date-fns";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { editText } from "@/api/nlu";
import { EditMessage } from "@/components/home/edit-bar";
import { EditInfo } from "@/components/home/edit-info";
import { EditLine } from "@/components/home/edit-line";
import { type OverlaySheetHandle, OverlaySheet } from "@/components/home/overlay-sheet";
import { T } from "@/components/home/t";
import { UiIcon, type UiIconName } from "@/components/Icons";
import { Button } from "@/components/ui/button";
import { ListRow } from "@/components/ui/panel";
import { Text } from "@/components/ui/text";
import { useToast } from "@/components/ui/toast";
import { KIND_TOKENS, type Kind, TypeBadge } from "@/components/ui/type-badge";
import type { CaptureSubmit, Slot } from "@/hooks/use-capture-submit";
import type { EditMsg } from "@/hooks/use-edit-state";
import { useOffline } from "@/hooks/use-offline";
import { dayLabel } from "@/lib/day-label";
import { dueText, saidOf, sentence, whenText } from "@/lib/home/edit-diff";
import { editPatch } from "@/lib/home/edit-fields";
import { editHints } from "@/lib/home/edit-hints";
import { t } from "@/lib/i18n";
import { token } from "@/lib/palette/theme";
import { showErrorToast } from "@/lib/task-toasts";
import { useColorScheme } from "@/lib/useColorScheme";

const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const lengthOf = (s: Slot) => Math.round((+s.end - +s.start) / 60_000);
const total = (list: Slot[]) => list.reduce((n, s) => n + lengthOf(s), 0);
const snap = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, Math.round(minutesOf(d) / SLOT_MINUTES) * SLOT_MINUTES);
const sameStart = (a: Slot, b: Slot) => +a.start === +b.start;

/** `item` with the length the sittings add up to, no longer the reader's guess. A repeat's length is each sitting's own, so it stays. */
const withTotal = (item: ReaderItem, minutes: number): ReaderItem =>
	item.rrule ? item : { ...item, durationMinutes: minutes, inferred: item.inferred.filter((k) => k !== "durationMinutes") };

/** `item` at `minutes`, its sittings still to place each as long as `longest`: without it the server may cut one in two. */
const uncut = (item: ReaderItem, minutes: number, longest: number): ReaderItem => ({ ...withTotal(item, minutes), sittingMinutes: longest });

/** The item and its list without sitting `i`. What stays is held, so Add saves exactly the sittings that are listed. */
export function withoutSitting(item: ReaderItem, list: Slot[], i: number): [ReaderItem, Slot[]] {
	const rest = list.filter((_, j) => j !== i).map((s) => ({ ...s, held: true }));
	return [withTotal(item, total(rest)), rest];
}

/** One sitting of a repeat as a task of its own, to find room for on `days`. */
const alone = (item: ReaderItem, minutes: number, days: string[]): ReaderItem => ({
	...item,
	type: "TASK",
	rrule: undefined,
	planKey: undefined,
	startsAt: undefined,
	notBefore: undefined,
	durationMinutes: minutes,
	sittingMinutes: minutes,
	inferred: item.inferred.filter((k) => k !== "durationMinutes"),
	days,
	deadline: `${[...days].sort().at(-1)} 23:59`,
});

/** The sitting as a saved session, so the saved sheet's line reader (`editPatch`) and wording apply to it. */
function pseudoOf(item: ReaderItem, s: Slot, due: Date | null, tz: string): Session {
	const iso = (d: Date) => zonedWallClockToUtc(d, tz).toISOString();
	return {
		id: "preview",
		title: item.title,
		note: null,
		location: item.location ?? null,
		durationMinutes: lengthOf(s),
		deadline: due ? iso(due) : null,
		type: "TASK",
		source: "USER",
		reminderMinutes: [],
		prepForSessionId: null,
		scheduledStartTime: iso(s.start),
		timetableGroupId: null,
		courseKey: null,
		late: false,
		windows: [],
		clocks: null,
		days: [],
		completedAt: null,
		createdAt: iso(s.start),
		updatedAt: iso(s.start),
	};
}

/** One sitting of the preview list: tap opens its sheet. Tags say it moved or runs past the deadline. */
export function SittingRow({
	slot,
	kind,
	now,
	late,
	onPress,
	testID,
}: {
	slot: Slot;
	kind: Kind;
	now: Date;
	late: boolean;
	onPress: () => void;
	testID?: string;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const hhmm = (d: Date) => format(d, "HH:mm");
	const day = dayLabel(slot.start, now);
	const tag = KIND_TOKENS.study;
	const lateInk = token(dark, KIND_TOKENS.exam.ink);
	return (
		<Pressable
			testID={testID}
			accessibilityRole="button"
			accessibilityLabel={[
				t("Edit the {day} session at {time}", { day, time: hhmm(slot.start) }),
				slot.moved ? t("Moved") : null,
				late ? t("After the deadline") : null,
			]
				.filter(Boolean)
				.join(", ")}
			onPress={onPress}
		>
			<ListRow
				lead={<TypeBadge kind={kind} size="mid" />}
				title={day}
				right={<UiIcon name="right" size={24} color={token(dark, "mutedForeground")} />}
				sub={
					<View style={{ gap: 4 }}>
						<T v="meta" style={{ fontVariant: ["tabular-nums"] }}>
							{t("{from} to {to}", { from: hhmm(slot.start), to: hhmm(slot.end) })}
						</T>
						{slot.moved ? (
							<View style={{ alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12, backgroundColor: token(dark, tag.fill) }}>
								<T v="meta" w="semibold" style={{ color: token(dark, tag.ink) }}>
									{t("Moved")}
								</T>
							</View>
						) : null}
						{late ? (
							<T v="meta" style={{ color: lateInk }}>
								{t("After the deadline")}
							</T>
						) : null}
					</View>
				}
			/>
		</Pressable>
	);
}

/** A line of the sheet under the title: an icon and a sentence (mockups `.note`). */
function Note({ icon, color, testID, children }: { icon: UiIconName; color?: string; testID: string; children: ReactNode }) {
	const dark = useColorScheme().isDarkColorScheme;
	const ink = color ?? token(dark, "mutedForeground");
	return (
		<View testID={testID} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, marginTop: 12, paddingHorizontal: 4 }}>
			<UiIcon name={icon} size={24} color={ink} />
			<T style={{ flex: 1, color: ink }}>{children}</T>
		</View>
	);
}

/**
 * A sitting of the capture preview in the item sheet (mockups/app.js `openSit`). The line reads as on a saved item.
 * A time or length holds this sitting there; a day, part of the day or clock range asks the server where it fits.
 * The other sittings stay where they are, and the list redraws behind the sheet.
 * Done keeps the list, Cancel drops it. The phone never places a sitting itself.
 */
export function SittingSheet({
	item,
	slots,
	index,
	tz,
	due,
	kind,
	late,
	peek,
	onPreview,
	onDone,
	onClose,
}: {
	item: ReaderItem;
	slots: Slot[];
	index: number;
	tz: string;
	/** The deadline on the wall clock, when the item has one. */
	due: Date | null;
	kind: Kind;
	late: (s: Slot) => boolean;
	peek: CaptureSubmit["peek"];
	/** The list as the sheet previews it, or null to put the confirmed one back. */
	onPreview: (list: Slot[] | null) => void;
	onDone: (item: ReaderItem, list: Slot[]) => void;
	onClose: () => void;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const offline = useOffline();
	const { toast } = useToast();
	const [list, setList] = useState(slots);
	const [i, setI] = useState(index);
	const [text, setText] = useState("");
	const [msg, setMsg] = useState<EditMsg>("");
	const [said, setSaid] = useState<string[]>([]);
	const busy = useRef(false);
	const [working, setWorking] = useState(false);
	const closed = useRef(false);
	const sheet = useRef<OverlaySheetHandle>(null);
	useEffect(() => () => void (closed.current = true), []);
	const source = useRef<"typed" | "voice">("typed");
	const was = useRef(slots);
	const own = list[i];
	const session = pseudoOf(item, own, due, tz);
	const hints = useMemo(() => editHints({ series: false, prep: false, place: false, upcoming: 0, deadline: !!due }), [!!due]);
	const today = format(zonedNow(tz), "yyyy-MM-dd");

	const close = () => {
		onPreview(null);
		onClose();
	};

	const send = async (line: string, from: "typed" | "voice") => {
		const words = line.trim();
		if (!words || busy.current || offline) return;
		setText(line);
		busy.current = true;
		setWorking(true);
		setMsg("");
		try {
			const now = zonedNow(tz);
			const fields = await editText({
				text: words,
				source: from,
				ref: { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate(), h: now.getHours(), mi: now.getMinutes() },
			});
			// This sheet is one sitting: adding others is the line's behind it.
			if (fields.sittings) return setMsg("unclear");
			// A sitting of a repeat has no deadline, but "buổi sáng" still means a time that day.
			const part = fields.windows || fields.after !== undefined || fields.before !== undefined;
			const patch = editPatch(fields, item.rrule && part ? { ...session, deadline: session.scheduledStartTime } : session, tz);
			const bounds = patch.windows || patch.days || patch.clocks;
			if (!patch.scheduledStartTime && !patch.durationMinutes && !bounds) return setMsg("unclear");

			const len = patch.durationMinutes ?? lengthOf(own);
			const others = list.filter((_, j) => j !== i);
			let target: Slot;
			if (patch.scheduledStartTime || !bounds) {
				const start = patch.scheduledStartTime && patch.scheduledStartTime !== session.scheduledStartTime ? snap(zonedDate(patch.scheduledStartTime, tz)) : own.start;
				target = { start, end: addMinutes(start, len), held: true };
			} else {
				// The server finds this sitting's room inside the new bounds, around the others.
				const asked = { windows: patch.windows as ReaderWindow[] | undefined, clocks: patch.clocks ?? undefined };
				const around = item.rrule
					? await peek({ ...alone(item, len, patch.days?.length ? patch.days : [format(own.start, "yyyy-MM-dd")]), ...asked }, [], others)
					: await peek({ ...uncut(item, len + total(others), len), ...asked, days: patch.days }, others);
				const mine = around.filter((p) => !others.some((k) => sameStart(k, p)));
				if (mine.length !== 1) return setMsg("full");
				target = { ...mine[0], held: true };
			}
			// The others stay where they are. Only one the new time lands on is placed again, and never one put there by hand or a repeat's.
			const hit = others.filter((k) => k.start < target.end && target.start < k.end);
			if (target.start < now || hit.some((k) => item.rrule || k.held)) return setMsg("full");
			const stay = others.filter((k) => !hit.includes(k));
			const placed = hit.length ? await peek(uncut(item, total(others) + len, Math.max(...hit.map(lengthOf))), [...stay, target]) : [...stay, target];
			const next = placed.map((s) => stay.find((k) => sameStart(k, s)) ?? s).sort((a, b) => +a.start - +b.start);
			// Closed while the preview ran: the list behind keeps the times Add will save.
			if (closed.current) return;
			const follow = next.filter((s) => !sameStart(s, target) && !others.some((o) => sameStart(o, s))).length;
			const says = [...saidOf(session, pseudoOf(item, target, due, tz), tz), ...(follow ? [t("{n} other sessions follow", { n: follow })] : [])];
			if (!says.length) return setMsg("same");
			const earlier = new Map(was.current.map((s) => [+s.start, s]));
			const marked = next.map((s) => ({ ...s, moved: !earlier.has(+s.start) || !!earlier.get(+s.start)?.moved }));
			setList(marked);
			setI(
				Math.max(
					0,
					marked.findIndex((s) => sameStart(s, target)),
				),
			);
			setSaid((x) => [...x, ...says]);
			setText("");
			onPreview(marked);
		} catch (error) {
			if (isAxiosError(error) && error.response?.status === 429) setMsg("quota");
			else if (isAxiosError(error) && !error.response) setMsg("offline");
			else if (isAxiosError(error) && error.response?.status === 409) setMsg("full");
			else showErrorToast(toast, error, "Couldn't preview");
		} finally {
			busy.current = false;
			setWorking(false);
		}
	};

	const drop = () => onDone(...withoutSitting(item, list, i));

	const note: ReactNode = msg ? (
		<EditMessage msg={msg as Exclude<EditMsg, "">} />
	) : offline ? (
		<Note icon="offline" testID="sit.offline">
			{t("Offline, reconnect to edit")}
		</Note>
	) : late(own) ? (
		<Note icon="warn" color={token(dark, "kindExamInk")} testID="sit.late">
			{t("This session is after the deadline")}
		</Note>
	) : null;

	return (
		<OverlaySheet ref={sheet} onClose={close} soft>
			<T v="t2" accessibilityRole="header" style={{ paddingHorizontal: 4 }}>
				{item.title}
			</T>
			<View testID="sit.when" style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, paddingHorizontal: 4 }}>
				<TypeBadge kind={kind} size="mini" />
				<T
					v="meta"
					w={said.length ? "semibold" : "medium"}
					style={[{ fontVariant: ["tabular-nums"], flex: 1 }, said.length ? { color: token(dark, "foreground") } : null]}
				>
					{whenText(session, tz, today)}
				</T>
			</View>
			<EditInfo info={{ place: null, note: null, due: dueText(session, tz), prep: item.prepFor ? { title: item.prepFor.title, done: 0, total: 1 } : null, repeat: null }} kind={kind} fresh={{}} />
			{note}
			{offline ? null : (
				<EditLine
					value={text}
					busy={working}
					hints={hints}
					tz={tz}
					onType={(words, from) => {
						source.current = from;
						setText(words);
						setMsg("");
					}}
					onSubmit={(words, from) => void send(words, from)}
				/>
			)}
			{said.length ? (
				<View style={{ marginTop: 12 }}>
					<View testID="sit.said" style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 4 }}>
						<UiIcon name="check" size={24} color={token(dark, "mintInk")} />
						<T style={{ flex: 1 }}>{sentence(said)}</T>
					</View>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 }}>
						<Button
							testID="sit.cancel"
							variant="secondary"
							accessibilityLabel={t("Cancel")}
							style={{ width: 64, height: 64, paddingHorizontal: 0 }}
							onPress={close}
						>
							<UiIcon name="x" size={26} color={token(dark, "foreground")} />
						</Button>
						<Button testID="sit.done" style={{ flex: 1 }} disabled={working} onPress={() => onDone(withTotal(item, total(list)), list)}>
							<UiIcon name="check" size={24} color={token(dark, "background")} />
							<Text>{t("Done")}</Text>
						</Button>
					</View>
				</View>
			) : (
				<View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 }}>
					<Button
						testID="sit.remove"
						disabled={working}
						variant="destructive"
						accessibilityLabel={t("Remove session")}
						style={{ width: 64, height: 64, paddingHorizontal: 0 }}
						onPress={drop}
					>
						<UiIcon name="trash" size={26} color={token(dark, "destructive")} />
					</Button>
					<Button testID="sit.done" variant="secondary" style={{ flex: 1 }} disabled={working} onPress={() => sheet.current?.dismiss()}>
						<Text>{t("Done")}</Text>
					</Button>
				</View>
			)}
		</OverlaySheet>
	);
}
