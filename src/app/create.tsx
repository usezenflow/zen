import { fromRrule, zonedNow } from "@/core";
import { AGENT_TEXT_MAX, allowedRanges, type ReaderItem } from "@/shared";
import { addMinutes } from "date-fns";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import { type ComponentRef, type ReactNode, useEffect, useRef, useState } from "react";
import { AppState, Keyboard, Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import Animated, { LayoutAnimationConfig } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SpinKoi } from "@/components/brand/spin-koi";
import { EmptyMark } from "@/components/brand/state-marks";
import { MicSun, OfflineLine, PhotoCard, usePalette, Wave } from "@/components/capture/capture-views";
import { ClashSheet } from "@/components/capture/clash-sheet";
import { PhotoMenu, type PhotoSource } from "@/components/capture/photo-menu";
import { SittingRow, SittingSheet, withoutSitting } from "@/components/capture/sitting-sheet";
import { EditMessage } from "@/components/home/edit-bar";
import { EditLine } from "@/components/home/edit-line";
import { RepeatEditor, repeatText, spanText } from "@/components/home/repeat-editor";
import { T, typeStyle } from "@/components/home/t";
import { UiIcon, type UiIconName, X } from "@/components/Icons";
import { Backdrop } from "@/components/ui/backdrop";
import { Button } from "@/components/ui/button";
import { Glass } from "@/components/ui/glass";
import { GlassButton } from "@/components/ui/glass-button";
import { Check, ListRow, Panel } from "@/components/ui/panel";
import { StateBlock } from "@/components/ui/state-block";
import { SwipeRemove } from "@/components/ui/swipe-remove";
import { Text } from "@/components/ui/text";
import { KIND_TOKENS, type Kind, TypeBadge } from "@/components/ui/type-badge";
import { painted, type Slot, squash, useCaptureSubmit } from "@/hooks/use-capture-submit";
import type { EditMsg } from "@/hooks/use-edit-state";
import { type Found, useClash } from "@/hooks/use-clash";
import { useDictation } from "@/hooks/use-dictation";
import { useLanguage } from "@/hooks/use-language";
import { selectOffline, useConnectivity } from "@/lib/connectivity";
import { dayLabel } from "@/lib/day-label";
import { parseStamp } from "@/lib/extract/adapt";
import { format, getLanguage, t, weekdayShort } from "@/lib/i18n";
import { APPEAR, LEAVE } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { usePreferences } from "@/lib/preferences";

const KIND: Record<ReaderItem["type"], Kind> = { EXAM: "exam", ASSIGNMENT: "asg", LECTURE: "lec", TASK: "task", DND: "dnd" };

/** Sittings shown before the rest fold into one row. */
const FOLD = 3;
const hhmm = (d: Date) => format(d, "HH:mm");
// A no-break space: a wrapped line must not split "T5 24/12".
const dayOf = (d: Date) => `${weekdayShort(d)}\u00a0${format(d, "d/M")}`;
/** "T2 28/12, 08:00, B1.04" for a stamp, with the place when there is one. */
const whenOf = (stamp: string, tz: string, place?: string) => {
	const s = parseStamp(stamp, tz);
	return [`${dayOf(s.day)}, ${hhmm(addMinutes(s.day, s.time))}`, place].filter(Boolean).join(", ");
};
const subOf = (it: ReaderItem, tz: string) =>
	it.startsAt
		? whenOf(it.startsAt, tz, it.location)
		: it.deadline
			? t("Due {when}", { when: whenOf(it.deadline, tz, it.location) })
			: it.days?.[0]
				? [dayOf(parseStamp(it.days[0], tz).day), it.location].filter(Boolean).join(", ")
				: (it.location ?? "");

const BYDAY_ORDER = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
const BYDAY_REF = BYDAY_ORDER.map((_, i) => new Date(2024, 0, 1 + i));

function rruleLabel(rrule?: string | null): string | null {
	if (!rrule) return null;
	if (/FREQ=MONTHLY/i.test(rrule)) return t("Monthly");
	const { freq, byday } = fromRrule(rrule);
	if (freq === "DAILY") return t("Daily");
	if (freq !== "WEEKLY") return null;
	const idx = [...new Set(byday.map((c) => BYDAY_ORDER.indexOf(c.trim().toUpperCase() as (typeof BYDAY_ORDER)[number])).filter((i) => i >= 0))].sort(
		(a, b) => a - b,
	);
	if (!idx.length) return t("Weekly");
	const contiguous = idx.length >= 3 && idx.every((d, i) => i === 0 || d === idx[i - 1] + 1);
	const days = contiguous
		? `${weekdayShort(BYDAY_REF[idx[0]])}–${weekdayShort(BYDAY_REF[idx[idx.length - 1]])}`
		: idx.map((d) => weekdayShort(BYDAY_REF[d])).join(", ");
	return t("Weekly {days}", { days });
}

function dueLabel(deadline: string, tz: string): string {
	const d = parseStamp(deadline, tz);
	return d.time === 23 * 60 + 59 ? t("Due {day}", { day: dayOf(d.day) }) : t("Due {when}", { when: whenOf(deadline, tz) });
}

const span = (s: Slot) => t("{from} to {to}", { from: hhmm(s.start), to: hhmm(s.end) });

function rangeClock(minutes: number): string {
	const h = Math.floor(minutes / 60) % 24;
	const m = minutes % 60;
	if (getLanguage() === "vi") return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
	return format(new Date(2024, 0, 1, h, m), "HH:mm");
}

function repeatRangeLabel(it: Pick<ReaderItem, "windows" | "clocks">): string | null {
	const ranges = allowedRanges(it.windows ?? [], it.clocks ?? []);
	if (!ranges.length) return null;
	return ranges.map(([lo, hi], i) => t(i === 0 ? "from {from} to {to}" : "{from} to {to}", { from: rangeClock(lo), to: rangeClock(hi) })).join(", ");
}

/** Sittings of a split task listed when its row unfolds. */
const UNFOLD = 7;

/** Where a listed task lands, one fact a line: a split one folds into its count and days behind a chevron. An unticked one is not placed. */
function PlacedLine({
	plan,
	picked,
	due,
	dueText,
	event,
	repeat,
	open,
	onToggle,
	dark,
}: {
	plan?: Slot[] | string;
	picked: boolean;
	due: ReturnType<typeof parseStamp> | null;
	dueText: string | null;
	/** The event the task prepares for. */
	event?: string;
	repeat: string | null;
	open: boolean;
	onToggle: () => void;
	dark: boolean;
}) {
	const red = { color: token(dark, KIND_TOKENS.exam.ink) };
	const slots = picked && Array.isArray(plan) ? plan : [];
	const late = !!due && slots.some((s) => s.end > addMinutes(due.day, due.time));
	const failed = picked && plan !== undefined && !slots.length;
	const line = (text: string | null, style?: { color: string }) =>
		text ? (
			<T v="meta" style={[{ fontVariant: ["tabular-nums"] }, style]}>
				{text}
			</T>
		) : null;
	const [first, last] = [slots[0], slots[slots.length - 1]];
	const summary =
		repeat ??
		(slots.length > 1
			? t("{n} sessions, {from} to {to}", { n: slots.length, from: dayOf(first.start), to: dayOf(last.start) })
			: first
				? `${dayOf(first.start)}, ${span(first)}`
				: null);
	const facts = (
		<>
			{late ? (
				<T v="meta" w="semibold" style={red}>
					{t("Past due")}
				</T>
			) : null}
			{line(dueText)}
			{line(event ?? null)}
		</>
	);
	if (slots.length < 2)
		return (
			<View style={{ gap: 4 }}>
				{failed ? line((typeof plan === "string" && plan) || t("No free time"), red) : picked && !plan ? line(t("Placing")) : null}
				{line(summary)}
				{facts}
			</View>
		);
	return (
		<Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} hitSlop={13} className="active:opacity-70" style={{ gap: 4 }}>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
				<View style={{ flexShrink: 1 }}>{line(summary)}</View>
				<View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
					<UiIcon name="down" size={16} color={token(dark, "mutedForeground")} />
				</View>
			</View>
			{facts}
			{open ? (
				<Animated.View entering={APPEAR} style={{ marginTop: 8, gap: 4 }}>
					{slots.slice(0, UNFOLD).map((s) => (
						<View key={+s.start}>{line(`${dayOf(s.start)}, ${span(s)}`)}</View>
					))}
					{slots.length > UNFOLD ? line(t("{n} more sessions", { n: slots.length - UNFOLD })) : null}
				</Animated.View>
			) : null}
		</Pressable>
	);
}

/**
 * The one screen for capture over the calendar, as the mockups' `capture.html`: `mode=type|voice|scan`
 * (`listen=1` is `voice`). One item typed or spoken is confirmed with its count; several, or a photo, are listed to pick from.
 */
export default function CreateScreen() {
	useLanguage();
	const router = useRouter();
	const navigation = useNavigation();
	const insets = useSafeAreaInsets();
	const { dark, ink, muted } = usePalette();
	const { mode, from, listen } = useLocalSearchParams<{ mode?: string; from?: PhotoSource; listen?: string }>();
	const start = mode ?? (listen === "1" ? "voice" : "type");
	const tz = usePreferences().prefs.timezone;
	const offline = useConnectivity(selectOffline);

	const [typing, setTyping] = useState(start === "type");
	const [voiceWanted, setVoiceWanted] = useState(start === "voice");
	const [scanning, setScanning] = useState(start === "scan");
	const [denied, setDenied] = useState(false);
	const [camDenied, setCamDenied] = useState(false);
	const [nohear, setNohear] = useState(false);
	const [kb, setKb] = useState(0);
	const { height } = useWindowDimensions();
	const [photo, setPhoto] = useState<string | null>(null);
	const [picked, setPicked] = useState<number[]>([]);
	/** Found tasks swiped off the list. */
	const [dropped, setDropped] = useState<number[]>([]);
	const [msg, setMsg] = useState<EditMsg>("");
	const [repeatOpen, setRepeatOpen] = useState(false);
	const [tapping, setTapping] = useState(false);
	const [unfolded, setUnfolded] = useState(false);
	const [sit, setSit] = useState<number | null>(null);
	const [live, setLive] = useState<Slot[] | null>(null);
	const [ask, setAsk] = useState<Found | null>(null);
	// The other tasks are moving to make room: Add waits.
	const [moving, setMoving] = useState(false);
	const {
		draft,
		draftRef,
		setDraft,
		busy,
		failed,
		setFailed,
		review,
		confirm,
		outcome,
		setOutcome,
		submit,
		sent,
		resend,
		change,
		followText,
		retry,
		confirmAll,
		confirmOne,
		peek,
		peekBatch,
		setSittings,
	} = useCaptureSubmit({
		tz,
		setTyping,
	});
	const clash = useClash(tz, !!confirm);
	const spoken = useRef<ComponentRef<typeof ScrollView>>(null);
	// Preview was pressed and the recogniser has not handed over the words yet.
	const [stopping, setStopping] = useState(false);
	const spoke = (text: string) => {
		setStopping(false);
		void submit(text, "voice");
	};
	const { level, startListening, stop } = useDictation({
		draftRef,
		setDraft,
		// A refused mic shows its own screen, not the keyboard.
		setTyping: () => {},
		setDenied,
		setFailed: (on) => (setStopping(false), setFailed(on)),
		tz,
		// Speech events reach every open mic: on the confirm screen the words belong to its edit line.
		onSpoken: (text) => void (confirm || review || spoke(text)),
		onNoMatch: () => {
			if (confirm) return;
			setStopping(false);
			setNohear(true);
		},
	});
	// The end event can fail to come: read the words already on screen instead of waiting for good.
	useEffect(() => {
		if (!stopping) return;
		const id = setTimeout(() => spoke(draftRef.current), 3000);
		return () => clearTimeout(id);
	}, [stopping]);

	useEffect(() => {
		const ios = Platform.OS === "ios";
		const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (e) => setKb(e.endCoordinates.height));
		const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setKb(0));
		return () => {
			show.remove();
			hide.remove();
		};
	}, []);

	const wantsVoice = useRef(voiceWanted);
	wantsVoice.current = voiceWanted;
	const listenNow = () => {
		setNohear(false);
		setVoiceWanted(true);
		setTyping(false);
		void startListening();
	};

	// Returning from system settings re-checks the mic.
	useEffect(() => {
		if (start === "voice") void startListening();
		const sub = AppState.addEventListener("change", (s) => {
			if (s !== "active") return;
			void ExpoSpeechRecognitionModule.getPermissionsAsync().then(
				(p) => {
					setDenied(!p.granted);
					if (p.granted && wantsVoice.current) void startListening();
				},
				() => {},
			);
		});
		return () => sub.remove();
	}, []);

	// iOS drops a picker opened while this modal is still coming in, so wait for it to arrive.
	useEffect(() => {
		if (start !== "scan") return;
		const off = navigation.addListener("transitionEnd" as never, () => {
			off();
			void scan(from ?? "camera");
		});
		return off;
	}, []);

	/** Camera or the photo library; the photo goes to text recognition, the text to the reader. */
	const scan = async (source: PhotoSource) => {
		const library = source === "library";
		if (busy) return;
		setScanning(true);
		setPhoto(null);
		setCamDenied(false);
		setOutcome(null);
		try {
			const ImagePicker = await import("expo-image-picker");
			if (!library && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
				setScanning(false);
				return setCamDenied(true);
			}
			const opts = { mediaTypes: ["images" as const], quality: 1 };
			const got = await (library ? ImagePicker.launchImageLibraryAsync(opts) : ImagePicker.launchCameraAsync(opts)).catch(() => null);
			if (!got || got.canceled || !got.assets[0]) {
				setScanning(false);
				return typing ? undefined : router.back();
			}
			setPhoto(got.assets[0].uri);
			const { ocr } = await import("@/lib/ocr");
			const joined = squash((await ocr(got.assets[0].uri)).join("\n")).slice(0, AGENT_TEXT_MAX);
			if (!joined) setOutcome("none");
			else await submit(joined, "ocr");
		} catch {
			setOutcome("none");
		}
		setScanning(false);
	};

	const turnMicOn = async () => {
		if (Platform.OS === "ios") return void Linking.openSettings();
		const p = await ExpoSpeechRecognitionModule.requestPermissionsAsync().catch(() => null);
		if (p?.granted) {
			setDenied(false);
			void startListening();
		}
	};

	// Where each listed item would land on one shared snapshot; a string says why not.
	const [planned, setPlanned] = useState<(Slot[] | string)[]>([]);
	const [previewAt, setPreviewAt] = useState<Date | undefined>(undefined);
	// The ticks `planned` answers. After a tick the old places stay on screen, and Add waits, until the new ones arrive.
	const [plannedFor, setPlannedFor] = useState<number[] | null>(null);
	const [opened, setOpened] = useState<number | null>(null);
	useEffect(() => {
		setPicked(review ? review.items.map((_, i) => i) : []);
		setDropped([]);
		setPlanned([]);
		setOpened(null);
	}, [review]);
	useEffect(() => {
		if (!review || !picked.length) return;
		let stale = false;
		const at = new Date();
		setPreviewAt(at);
		const pickedIdx = review.items.map((_, i) => i).filter((i) => picked.includes(i));
		// The tick shows first; a later tick skips this plan.
		void painted()
			.then(() => (stale ? [] : peekBatch(pickedIdx.map((i) => review.items[i]), at)))
			.then((results) => {
				if (stale) return;
				const next: (Slot[] | string)[] = [];
				pickedIdx.forEach((origIdx, k) => {
					next[origIdx] = results[k];
				});
				setPlanned(next);
				setPlannedFor(picked);
			});
		return () => {
			stale = true;
		};
	}, [review, picked]);
	// `at` stays the same through a sitting sheet's edits; a new plan replaces it.
	useEffect(() => (setMsg(""), setUnfolded(false), setSit(null), setLive(null)), [confirm?.at]);

	const offlineRow = offline ? <OfflineLine text={t("Saved, we'll plan it online")} testID="capture-offline" /> : null;
	// Cancel or leaving the screen: a clash move still on its way is undone, and the new item is not saved.
	const leaving = useRef(false);
	useEffect(() => {
		leaving.current = false; // development mounts twice
		return () => void (leaving.current = true);
	}, []);
	const close = () => {
		leaving.current = true;
		setDraft("");
		setFailed(false);
		router.back();
	};

	const action = (label: string, onPress: () => void, opts: { icon?: UiIconName; primary?: boolean; testID?: string; disabled?: boolean } = {}) => (
		<Button
			testID={opts.testID}
			variant={opts.primary ? "default" : "secondary"}
			disabled={opts.disabled}
			accessibilityLabel={label}
			className="w-full"
			onPress={onPress}
		>
			{opts.icon ? <UiIcon name={opts.icon} size={24} color={token(dark, opts.primary ? "primaryForeground" : "foreground")} /> : null}
			<Text>{label}</Text>
		</Button>
	);
	const cancel = (testID = "capture-close") => action(t("Cancel"), close, { testID });
	const two = (a: ReactNode, b: ReactNode) => (
		<View style={{ flexDirection: "row", gap: 12 }}>
			<View style={{ flex: 1 }}>{a}</View>
			<View style={{ flex: 1 }}>{b}</View>
		</View>
	);
	const title = (text: string) => (
		<T v="t2" className="text-center">
			{text}
		</T>
	);
	/** One step over the dim. The dim stays put while steps, told apart by `step`, cross over; the first one comes in with the screen's own fade. */
	const layer = (step: string, body: ReactNode, onBack?: () => void) => (
		<LayoutAnimationConfig skipEntering skipExiting>
			<View style={{ flex: 1 }}>
				<Pressable accessible={!!onBack} accessibilityLabel={t("Cancel")} disabled={!onBack} onPress={onBack} style={StyleSheet.absoluteFill}>
					<Backdrop dark={dark} />
				</Pressable>
				<Animated.View
					key={step}
					entering={APPEAR}
					exiting={LEAVE}
					pointerEvents={onBack ? "box-none" : "auto"}
					style={[
						StyleSheet.absoluteFill,
						{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: kb ? kb + 8 : Math.max(30, insets.bottom + 12), justifyContent: onBack ? "flex-end" : undefined },
					]}
				>
					{body}
				</Animated.View>
			</View>
		</LayoutAnimationConfig>
	);
	/** A state: the lead, a title, one line, and the way out. */
	const say = (head: string, body: string | null, lead: ReactNode, foot: ReactNode, extra?: ReactNode) =>
		layer(
			head,
			<>
				<View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16 }}>
					{lead}
					<View style={{ gap: 8 }}>
						<T v="t1" className="text-center">
							{head}
						</T>
						{body ? (
							<T v="meta" className="text-center">
								{body}
							</T>
						) : null}
					</View>
					{extra}
				</View>
				{foot}
			</>,
		);
	const byHand = (
		<Animated.View entering={APPEAR} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, marginTop: 12, paddingHorizontal: 4 }}>
			<UiIcon name="pencil" size={24} color={muted} />
			<T style={{ flex: 1 }}>{t("Edited by hand")}</T>
			<Button testID="capture-use-text" variant="secondary" size="act" disabled={!!busy || moving || tapping} onPress={followText}>
				<Text>{t("Use the text")}</Text>
			</Button>
		</Animated.View>
	);
	const badge = (kind: Kind, icon: UiIconName) => <TypeBadge kind={kind} icon={<UiIcon name={icon} size={28} />} />;

	if (review) {
		const left = review.items.length - dropped.length;
		const drop = (i: number) => {
			if (left === 1) return close();
			setDropped((d) => [...d, i]);
			setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : p));
		};
		return layer(
			"review",
			<>
				<T v="t2">{t("Found {n} tasks", { n: left })}</T>
				<ScrollView style={{ flex: 1, marginTop: 16 }} showsVerticalScrollIndicator={false}>
					<Panel>
						{review.items.map((it, i) => {
							if (dropped.includes(i)) return null;
							const repeat = rruleLabel(it.rrule);
							return (
								<SwipeRemove key={i} onRemove={() => drop(i)}>
									<ListRow
										lead={<TypeBadge kind={KIND[it.type]} size="mid" />}
										title={it.title}
										sub={
											it.startsAt ? (
												<View style={{ gap: 4 }}>
													<T v="meta" style={{ fontVariant: ["tabular-nums"] }}>
														{subOf(it, tz)}
													</T>
													{repeat ? <T v="meta">{repeat}</T> : null}
												</View>
											) : (
												<PlacedLine
													plan={planned[i]}
													picked={picked.includes(i)}
													due={it.deadline && !it.rrule ? parseStamp(it.deadline, tz) : null}
													dueText={it.deadline && !it.rrule ? dueLabel(it.deadline, tz) : null}
													event={it.prepFor?.title}
													repeat={repeat ? [repeat, repeatRangeLabel(it)].filter(Boolean).join(", ") : null}
													open={opened === i}
													onToggle={() => setOpened((o) => (o === i ? null : i))}
													dark={dark}
												/>
											)
										}
										right={
											<Check
												on={picked.includes(i)}
												label={it.title}
												onPress={() => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]))}
												onDelete={() => drop(i)}
											/>
										}
									/>
								</SwipeRemove>
							);
						})}
					</Panel>
				</ScrollView>
				{review.kept ? byHand : null}
				<T v="meta" className="mt-3 text-center">
					{review.items.some((it, i) => it.type === "EXAM" && picked.includes(i)) ? t("We'll add revision sessions") : " "}
				</T>
				<View style={{ gap: 12, marginTop: 12 }}>
					{action(
						picked.length ? t("Add {n} tasks", { n: picked.length }) : t("Add"),
						() => {
							const pickedIdx = review.items.map((_, i) => i).filter((i) => picked.includes(i));
							confirmAll(
								pickedIdx.map((i) => review.items[i]),
								previewAt,
							);
						},
						{
							icon: "check",
							primary: true,
							testID: "capture-confirm-all",
							disabled: !picked.length || plannedFor !== picked || picked.some((i) => !planned[i]) || picked.every((i) => typeof planned[i] === "string"),
						},
					)}
					{cancel()}
				</View>
			</>,
		);
	}
	if (confirm) {
		const slots = live ?? confirm.slots;
		const n = slots.length;
		const gone = !n && !!confirm.edited;
		// Words changed but not sent: Add would save the plan of the old ones.
		const unsent = !!draft.trim() && squash(draft) !== sent.current.text;
		const now = zonedNow(tz);
		// Each day of a repeat is its own deadline.
		const due = confirm.item.deadline && !confirm.item.rrule ? parseStamp(confirm.item.deadline, tz) : null;
		const dueAt = due ? addMinutes(due.day, due.time) : null;
		const isLate = (s: Slot) => !!dueAt && s.end > dueAt;
		const late = slots.filter(isLate).length;
		const shown = unfolded || n <= FOLD + 1 ? slots : slots.slice(0, FOLD);
		const kind = KIND[confirm.item.type];
		const dayKeys = [...new Set(slots.map((s) => format(s.start, "yyyy-MM-dd")))].sort();
		const clocks = new Set(slots.map((s) => hhmm(s.start)));
		const lateInk = token(dark, KIND_TOKENS.exam.ink);
		return layer(
			"confirm",
			<>
				<ScrollView style={{ flex: 1, marginTop: 16 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
					{confirm.item.rrule && n ? (
						<View style={{ marginBottom: 12 }}>
							<Panel>
								<ListRow
									testID="capture-repeat"
									lead={<TypeBadge kind={kind} size="mid" icon={<UiIcon name="repeat" size={22} />} />}
									title={repeatText(dayKeys)}
									sub={spanText(dayKeys)}
									label={`${t("Change the repeat")}, ${repeatText(dayKeys)}, ${spanText(dayKeys)}`}
									right={
										<View style={{ transform: [{ rotate: repeatOpen ? "180deg" : "0deg" }] }}>
											<UiIcon name="down" size={24} color={muted} />
										</View>
									}
									onPress={() => setRepeatOpen((o) => !o)}
								/>
							</Panel>
							{repeatOpen ? (
								<RepeatEditor
									days={dayKeys}
									from={dayKeys[0]}
									today={format(now, "yyyy-MM-dd")}
									time={clocks.size === 1 ? slots[0].start.getHours() * 60 + slots[0].start.getMinutes() : null}
									minutes={Math.round((+slots[0].end - +slots[0].start) / 60_000)}
									busy={!!busy}
									onDirty={setTapping}
									onChange={(rule, fields) => change(rule, fields).then(setMsg)}
								/>
							) : null}
						</View>
					) : null}
					{confirm.item.prepFor && confirm.item.deadline ? (
						<View style={{ marginBottom: 12 }}>
							<Panel>
								<ListRow
									testID="capture-event"
									lead={<TypeBadge kind={KIND[confirm.item.prepFor.type as ReaderItem["type"]]} size="mid" />}
									title={confirm.item.prepFor.title}
									sub={dueLabel(confirm.item.deadline, tz)}
								/>
							</Panel>
						</View>
					) : null}
					<Animated.View key={n ? "list" : gone ? "gone" : "full"} entering={APPEAR} exiting={LEAVE}>
						{n ? (
							<Panel>
								{shown.map((s, i) => (
									<Animated.View key={+s.start} entering={unfolded && i >= FOLD ? APPEAR : undefined}>
										<SwipeRemove onRemove={busy || tapping ? undefined : () => setSittings(...withoutSitting(confirm.item, slots, i))}>
											<SittingRow testID={`capture-sit-${i}`} slot={s} kind={kind} now={now} late={isLate(s)} onPress={() => setSit(i)} />
										</SwipeRemove>
									</Animated.View>
								))}
								{shown.length < n ? (
									<ListRow
										testID="capture-more"
										lead={
											<View
												style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: token(dark, "btn") }}
											>
												<UiIcon name="week" size={22} color={ink} />
											</View>
										}
										title={t("{n} more sessions", { n: n - FOLD })}
										sub={t("Until {day}", { day: dayLabel(slots[n - 1].start, now) })}
										right={<UiIcon name="down" size={24} color={muted} />}
										onPress={() => setUnfolded(true)}
									/>
								) : null}
							</Panel>
						) : gone ? (
							<StateBlock testID="capture-gone" mark={<EmptyMark size={64} />} title={t("All sessions removed")} text={t("Type a count to plan again")} />
						) : (
							<StateBlock testID="capture-no-room" mark={<EmptyMark size={64} />} title={t("No free time")} text={t("Try another day or a shorter task")} />
						)}
					</Animated.View>
					{late && dueAt ? (
						<Animated.View entering={APPEAR} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 4 }} accessibilityRole="alert">
							<UiIcon name="warn" size={24} color={lateInk} />
							<T style={{ flex: 1, color: lateInk }}>{t("{n} sessions after the {day} deadline", { n: late, day: dayOf(dueAt) })}</T>
						</Animated.View>
					) : null}
				</ScrollView>
				{confirm.byText ? byHand : null}
				{msg ? <EditMessage msg={msg} /> : null}
				<EditLine
					value={draft}
					sent={sent.current.text}
					maxLength={AGENT_TEXT_MAX}
					hints={[t("Add a task")]}
					tz={tz}
					busy={!!busy}
					onType={(x) => (setDraft(x), setMsg(""))}
					onSubmit={(x, via) => void resend(x, via).then(setMsg)}
				/>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 }}>
					<GlassButton testID="capture-close" accessibilityLabel={t("Cancel")} icon={X} onPress={close} />
					<View style={{ flex: 1 }}>
						{/* No free time and no clash to move out of: nothing to add, so the line above is the way on. */}
						{!n && !gone && clash.ready && !clash.find(confirm.item, confirm.slots.length, kind) ? null : action(
							n > 1 ? t("Add {n} sessions", { n }) : gone ? t("Add") : t("Add 1 task"),
							() => {
								const found = clash.find(confirm.item, confirm.slots.length, kind);
								if (found) setAsk(found);
								else confirmOne();
							},
							{
								icon: "check",
								primary: true,
								testID: "capture-confirm",
								disabled: gone || unsent || moving || tapping || !!busy || !clash.ready,
							},
						)}
					</View>
				</View>
				{ask ? (
					<ClashSheet
						{...ask.sheet}
						onClose={() => setAsk(null)}
						onPick={(pick) => {
							setAsk(null);
							setMoving(true);
							void clash.apply(ask, pick, () => !leaving.current, confirmOne).finally(() => setMoving(false));
						}}
					/>
				) : null}
				{sit !== null && slots[sit] ? (
					<SittingSheet
						item={confirm.item}
						slots={slots}
						index={sit}
						tz={tz}
						due={dueAt}
						kind={kind}
						late={isLate}
						peek={peek}
						onPreview={setLive}
						onDone={(item, list) => (setSittings(item, list), setLive(null), setSit(null))}
						onClose={() => setSit(null)}
					/>
				) : null}
			</>,
		);
	}
	if (failed) {
		return say(
			t("Something went wrong"),
			t("Your text is saved"),
			badge("danger", "warn"),
			two(
				cancel(),
				action(t("Try again"), retry, { icon: "retry", primary: true, testID: "capture-retry" }),
			),
		);
	}
	if (outcome === "unclear") {
		return say(
			t("What task?"),
			t("Add a task name, like study maths"),
			badge("task", "warn"),
			two(
				cancel(),
				action(t("Edit"), () => (setOutcome(null), setTyping(true)), { icon: "pencil", primary: true }),
			),
		);
	}
	if (outcome === "preview") {
		return say(
			t("Couldn't preview"),
			null,
			badge("danger", "warn"),
			two(
				cancel(),
				action(t("Try again"), retry, { icon: "retry", primary: true, testID: "capture-retry" }),
			),
		);
	}
	if (outcome === "none") {
		return say(
			t("Couldn't read the photo"),
			t("Use a clear photo of the whole page"),
			badge("task", "page"),
			<View style={{ gap: 12 }}>
				{action(t("Take a photo"), () => void scan("camera"), { icon: "camera", primary: true })}
				{action(t("Choose from library"), () => void scan("library"), { icon: "image" })}
				{cancel()}
			</View>,
		);
	}
	if (camDenied) {
		return say(
			t("Allow the camera"),
			t("Turn it on in Settings"),
			badge("exam", "camera"),
			two(
				cancel(),
				action(t("Open settings"), () => void Linking.openSettings(), { primary: true }),
			),
		);
	}
	if (scanning && !photo) return layer("camera", null);
	if (scanning) {
		return layer(
			"photo",
			<>
				{title(t("Reading the photo"))}
				<PhotoCard uri={photo ?? undefined} />
				<View style={{ marginTop: 16 }}>{cancel()}</View>
			</>,
		);
	}
	if (busy || stopping) {
		return layer(
			"busy",
			<>
				{title(t(busy === "saving" ? "Saving" : "Reading"))}
				<View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16 }}>
					<SpinKoi size={64} />
					<T v="t3" numberOfLines={3} className="text-center text-muted-foreground">
						{draft}
					</T>
				</View>
				{busy === "saving" ? null : cancel()}
			</>,
		);
	}
	if (voiceWanted && denied && !typing) {
		return say(
			t("Allow the microphone"),
			t("Turn it on in Settings"),
			badge("exam", "micOff"),
			two(
				cancel(),
				action(t("Open settings"), () => void turnMicOn(), { primary: true }),
			),
		);
	}
	if (nohear) {
		return say(
			t("Didn't catch that"),
			t("Say it again, or type it"),
			<MicSun size={80} label={t("Say again")} onPressIn={listenNow} onPressOut={() => {}} />,
			two(
				cancel(),
				action(t("Type it"), () => (setNohear(false), setVoiceWanted(false), setTyping(true)), { icon: "keyboard" }),
			),
		);
	}
	if (!typing) {
		// Voice, also the moment before the first word.
		return layer(
			"voice",
			<>
				{title(t("Listening"))}
				<View style={{ flex: 1, justifyContent: "center", gap: 16 }}>
					<Wave level={level} />
					<ScrollView
						ref={spoken}
						style={{ flexGrow: 0, maxHeight: height * 0.4 }}
						showsVerticalScrollIndicator={false}
						onContentSizeChange={() => spoken.current?.scrollToEnd({ animated: false })}
					>
						{/* Past about three lines, centred text is hard to read. */}
						<T v="t2" className={draft.length > 80 ? undefined : "text-center"}>
							{draft}
						</T>
					</ScrollView>
					{offlineRow}
				</View>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
					<GlassButton testID="capture-close" accessibilityLabel={t("Cancel")} icon={X} onPress={() => (stop(), close())} />
					<View style={{ flex: 1 }}>
						{/* Stopping ends the session; its end event reads the words once (useDictation `onSpoken`). */}
						{action(t("Preview"), () => (setStopping(true), stop()), { icon: "check", primary: true, testID: "capture-voice-done", disabled: !draft.trim() })}
					</View>
				</View>
			</>,
		);
	}

	const send = () => {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
		void submit(draft);
	};
	return layer(
		"typing",
		<View style={{ marginTop: 12, gap: 12 }}>
			{offlineRow}
			<Glass radius={34} clear style={{ minHeight: 68, flexDirection: "row", alignItems: "flex-end", paddingVertical: 6, paddingLeft: 8, paddingRight: 6 }}>
				<View style={{ marginBottom: 4 }}>
					<PhotoMenu testID="capture-scan" color={ink} onPick={(source) => void scan(source)} />
				</View>
				<TextInput
					testID="capture-input"
					autoFocus
					multiline
					textAlignVertical="top"
					onKeyPress={(e) => {
						const k = e.nativeEvent as unknown as KeyboardEvent;
						if (Platform.OS !== "web" || k.key !== "Enter" || k.shiftKey) return;
						e.preventDefault();
						if (draft.trim()) send();
					}}
					value={draft}
					maxLength={AGENT_TEXT_MAX}
					editable={!busy}
					onChangeText={setDraft}
					placeholder={t("Add a task")}
					placeholderTextColor={muted}
					cursorColor={ink}
					accessibilityLabel={t("Add a task")}
					style={{
						flex: 1,
						minWidth: 0,
						minHeight: 56,
						maxHeight: Math.max(81, (height - insets.top - kb) * 0.6),
						zIndex: 1,
						paddingLeft: 4,
						paddingTop: 15,
						paddingBottom: 16,
						...typeStyle("t3"),
						color: ink,
						...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
					}}
				/>
				<Pressable
					testID="capture-send"
					accessibilityRole="button"
					accessibilityLabel={t("Preview")}
					disabled={!draft.trim()}
					accessibilityState={{ disabled: !draft.trim() }}
					onPress={send}
					style={{
						width: 56,
						height: 56,
						borderRadius: 28,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: token(dark, draft.trim() ? "primary" : "btn"),
					}}
				>
					<UiIcon name="up" size={28} strokeWidth={2} color={token(dark, draft.trim() ? "primaryForeground" : "mutedForeground")} />
				</Pressable>
			</Glass>
		</View>,
		() => (kb && draft.trim() ? Keyboard.dismiss() : close()),
	);
}
