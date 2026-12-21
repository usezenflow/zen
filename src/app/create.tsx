import { fromRrule, zonedNow } from "@/core";
import { AGENT_TEXT_MAX, allowedRanges, type ReaderItem } from "@/shared";
import { addMinutes } from "date-fns";
import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AppState, Keyboard, Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SpinKoi } from "@/components/brand/spin-koi";
import { EmptyMark } from "@/components/brand/state-marks";
import { MicSun, OfflineLine, PhotoCard, usePalette, Wave } from "@/components/capture/capture-views";
import { ClashSheet } from "@/components/capture/clash-sheet";
import { SittingRow, SittingSheet } from "@/components/capture/sitting-sheet";
import { EditLine } from "@/components/home/edit-line";
import { T } from "@/components/home/t";
import { UiIcon, type UiIconName, X } from "@/components/Icons";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Glass } from "@/components/ui/glass";
import { GlassButton } from "@/components/ui/glass-button";
import { Check, ListRow, Panel } from "@/components/ui/panel";
import { StateBlock } from "@/components/ui/state-block";
import { Text } from "@/components/ui/text";
import { useToast } from "@/components/ui/toast";
import { KIND_TOKENS, type Kind, TypeBadge } from "@/components/ui/type-badge";
import { type Slot, squash, useCaptureSubmit } from "@/hooks/use-capture-submit";
import { type Found, useClash } from "@/hooks/use-clash";
import { useDictation } from "@/hooks/use-dictation";
import { useLanguage } from "@/hooks/use-language";
import { selectOffline, useConnectivity } from "@/lib/connectivity";
import { dayLabel } from "@/lib/day-label";
import { parseStamp } from "@/lib/extract/adapt";
import { format, getLanguage, t, weekdayShort } from "@/lib/i18n";
import { OcrUnavailable } from "@/lib/ocr-error";
import { token } from "@/lib/palette/theme";
import { usePreferences } from "@/lib/preferences";

const KIND: Record<ReaderItem["type"], Kind> = { EXAM: "exam", ASSIGNMENT: "asg", LECTURE: "lec", TASK: "task", DND: "dnd" };

/** The dim over the calendar, blurred on iOS, as the mockups' `.dim`. */
function Dim({ dark }: { dark: boolean }) {
	return (
		<View pointerEvents="none" style={StyleSheet.absoluteFill}>
			{Platform.OS === "ios" ? <BlurView intensity={22} tint={dark ? "dark" : "light"} style={StyleSheet.absoluteFill} /> : null}
			<View
				style={[
					StyleSheet.absoluteFill,
					{ backgroundColor: token(dark, "dim") },
					Platform.OS === "web" ? ({ backdropFilter: "blur(22px)", WebkitBackdropFilter: "blur(22px)" } as object) : null,
				]}
			/>
		</View>
	);
}

/** Sittings shown before the rest fold into one row. */
const FOLD = 3;
const hhmm = (d: Date) => format(d, "HH:mm");
const dayOf = (d: Date) => `${weekdayShort(d)} ${format(d, "d/M")}`;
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

const span = (s: Slot) => `${hhmm(s.start)} – ${hhmm(s.end)}`;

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

/** Where a listed task lands, on one line; a split one folds into its count and days, and unfolds on tap. */
function PlacedLine({
	plan,
	due,
	dueText,
	repeat,
	open,
	dark,
}: {
	plan?: Slot[] | string;
	due: ReturnType<typeof parseStamp> | null;
	dueText: string | null;
	repeat: string | null;
	open: boolean;
	dark: boolean;
}) {
	const red = { color: token(dark, KIND_TOKENS.exam.ink) };
	const dueLine = dueText ? (
		<T v="meta" style={{ fontVariant: ["tabular-nums"], marginTop: 4 }}>
			{dueText}
		</T>
	) : null;
	if (!plan)
		return (
			<>
				<T v="meta">{t("Placing")}</T>
				{repeat ? (
					<T v="meta" style={{ marginTop: 4 }}>
						{repeat}
					</T>
				) : null}
				{dueLine}
			</>
		);
	if (typeof plan === "string" || !plan.length)
		return (
			<>
				<T v="meta" style={red}>
					{typeof plan === "string" && plan ? plan : t("No free time")}
				</T>
				{repeat ? (
					<T v="meta" style={{ marginTop: 4 }}>
						{repeat}
					</T>
				) : null}
				{dueLine}
			</>
		);
	const late = !!due && plan.some((s) => s.end > addMinutes(due.day, due.time));
	const [first, last] = [plan[0], plan[plan.length - 1]];
	const summary =
		repeat ??
		(plan.length === 1
			? `${dayOf(first.start)}, ${span(first)}`
			: t("{n} sessions, {from} to {to}", { n: plan.length, from: dayOf(first.start), to: dayOf(last.start) }));
	return (
		<>
			<T v="meta" style={{ fontVariant: ["tabular-nums"] }}>
				{late ? <T v="meta" w="semibold" style={red}>{`${t("Past due")} `}</T> : null}
				{summary}
			</T>
			{dueLine}
			{open ? (
				<View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: token(dark, "line"), gap: 4 }}>
					{plan.slice(0, 7).map((s) => (
						<View key={+s.start} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
							<T v="meta">{dayOf(s.start)}</T>
							<T v="meta" style={{ fontVariant: ["tabular-nums"] }}>
								{span(s)}
							</T>
						</View>
					))}
				</View>
			) : null}
		</>
	);
}

/**
 * The one screen for capture over the calendar, as the mockups' `capture.html`: `mode=type|voice|scan`
 * (`listen=1` is `voice`). One item typed or spoken is confirmed with its count; several, or a photo, are listed to pick from.
 */
export default function CreateScreen() {
	useLanguage();
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { dark, ink, muted } = usePalette();
	const { toast } = useToast();
	const { mode, from, listen } = useLocalSearchParams<{ mode?: string; from?: string; listen?: string }>();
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
	const [fix, setFix] = useState("");
	const [unfolded, setUnfolded] = useState(false);
	const [sit, setSit] = useState<number | null>(null);
	const [live, setLive] = useState<Slot[] | null>(null);
	const [ask, setAsk] = useState<Found | null>(null);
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
		sent,
		submit,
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
	const { listening, level, startListening, micHold, micRelease, stop } = useDictation({
		draftRef,
		setDraft,
		// A refused mic shows its own screen, not the keyboard.
		setTyping: () => {},
		setDenied,
		setFailed,
		tz,
		onSpoken: (text) => void submit(text, "voice"),
		onNoMatch: () => setNohear(true),
	});

	useEffect(() => {
		const ios = Platform.OS === "ios";
		const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (e) => setKb(e.endCoordinates.height));
		const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setKb(0));
		return () => {
			show.remove();
			hide.remove();
		};
	}, []);

	const listenNow = () => {
		setNohear(false);
		setVoiceWanted(true);
		setTyping(false);
		void startListening();
	};

	// Returning from system settings re-checks the mic.
	useEffect(() => {
		if (start === "voice") void startListening();
		if (start === "scan") void scan(from === "library");
		const sub = AppState.addEventListener("change", (s) => {
			if (s !== "active") return;
			void ExpoSpeechRecognitionModule.getPermissionsAsync().then(
				(p) => {
					setDenied(!p.granted);
					if (p.granted && voiceWanted) void startListening();
				},
				() => {},
			);
		});
		return () => sub.remove();
	}, []);

	/** Camera, or the photo library on a hold; the photo goes to text recognition, the text to the reader. */
	const scan = async (library: boolean) => {
		if (busy) return;
		setScanning(true);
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
				return router.back();
			}
			setPhoto(got.assets[0].uri);
			const { ocr } = await import("@/lib/ocr");
			const joined = squash((await ocr(got.assets[0].uri)).join("\n")).slice(0, AGENT_TEXT_MAX);
			if (!joined) setOutcome("none");
			else await submit(joined, "ocr");
		} catch (e) {
			if (e instanceof OcrUnavailable) setOutcome("none");
			else toast({ title: t("Request failed"), variant: "destructive" });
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

	useEffect(() => setPicked(review ? review.items.map((_, i) => i) : []), [review]);
	// Where each listed item would land on one shared snapshot; a string says why not.
	const [planned, setPlanned] = useState<(Slot[] | string)[]>([]);
	const [previewAt, setPreviewAt] = useState<Date | undefined>(undefined);
	const [opened, setOpened] = useState<number | null>(null);
	useEffect(() => {
		setPlanned([]);
		setOpened(null);
		if (!review || !picked.length) return;
		let stale = false;
		const at = new Date();
		setPreviewAt(at);
		const pickedIdx = review.items.map((_, i) => i).filter((i) => picked.includes(i));
		void peekBatch(
			pickedIdx.map((i) => review.items[i]),
			at,
		).then((results) => {
			if (stale) return;
			const next: (Slot[] | string)[] = [];
			pickedIdx.forEach((origIdx, k) => {
				next[origIdx] = results[k];
			});
			setPlanned(next);
		});
		return () => {
			stale = true;
		};
	}, [review, picked]);
	// `words` stays the same through a sitting sheet's edits; a new read replaces it.
	useEffect(() => (setFix(""), setUnfolded(false), setSit(null), setLive(null)), [confirm?.words]);

	const offlineRow = offline ? <OfflineLine text={t("Saved, we'll plan it online")} testID="capture-offline" /> : null;
	const close = () => {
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
	const layer = (body: ReactNode, justify?: "flex-end") => (
		<View style={{ flex: 1 }}>
			<Dim dark={dark} />
			<View style={{ flex: 1, paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: kb ? kb + 8 : 30, justifyContent: justify }}>{body}</View>
		</View>
	);
	/** A state: the lead, a title, one line, and the way out. */
	const say = (head: string, body: string, lead: ReactNode, foot: ReactNode, extra?: ReactNode) =>
		layer(
			<>
				<View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16 }}>
					{lead}
					<T v="t1" className="text-center">
						{head}
					</T>
					<T v="meta" className="text-center">
						{body}
					</T>
					{extra}
				</View>
				{foot}
			</>,
		);
	const badge = (kind: Kind, icon: UiIconName) => <TypeBadge kind={kind} icon={<UiIcon name={icon} size={28} />} />;

	if (review) {
		return layer(
			<>
				<T v="t1">{t("Found {n} tasks", { n: review.items.length })}</T>
				<ScrollView style={{ flex: 1, marginTop: 16 }} showsVerticalScrollIndicator={false}>
					<Panel>
						{review.items.map((it, i) => {
							const repeat = rruleLabel(it.rrule);
							return (
								<ListRow
									key={i}
									lead={<TypeBadge kind={KIND[it.type]} size="mid" />}
									title={it.title}
									sub={
										it.startsAt ? (
											<>
												<T v="meta" style={{ fontVariant: ["tabular-nums"] }}>
													{subOf(it, tz)}
												</T>
												{repeat ? (
													<T v="meta" style={{ marginTop: 4 }}>
														{repeat}
													</T>
												) : null}
											</>
										) : (
											<PlacedLine
												plan={planned[i]}
												due={it.deadline ? parseStamp(it.deadline, tz) : null}
												dueText={it.deadline ? dueLabel(it.deadline, tz) : null}
												repeat={repeat ? [repeat, repeatRangeLabel(it)].filter(Boolean).join(", ") : null}
												open={opened === i}
												dark={dark}
											/>
										)
									}
									onPress={Array.isArray(planned[i]) && planned[i].length > 1 ? () => setOpened((o) => (o === i ? null : i)) : undefined}
									right={
										<Check on={picked.includes(i)} label={it.title} onPress={() => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]))} />
									}
								/>
							);
						})}
					</Panel>
				</ScrollView>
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
							disabled: !picked.length || picked.some((i) => !planned[i]) || picked.every((i) => typeof planned[i] === "string"),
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
		const now = zonedNow(tz);
		const due = confirm.item.deadline ? parseStamp(confirm.item.deadline, tz) : null;
		const dueAt = due ? addMinutes(due.day, due.time) : null;
		const isLate = (s: Slot) => !!dueAt && s.end > dueAt;
		const late = slots.filter(isLate).length;
		const shown = unfolded || n <= FOLD + 1 ? slots : slots.slice(0, FOLD);
		const kind = KIND[confirm.item.type];
		const lateInk = token(dark, KIND_TOKENS.exam.ink);
		return layer(
			<>
				<T v="t1" numberOfLines={2} style={{ paddingHorizontal: 4 }}>
					{confirm.item.title}
				</T>
				{confirm.words.length ? (
					<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
						{confirm.words.map((w) => (
							<Chip key={w}>{w}</Chip>
						))}
					</View>
				) : null}
				<ScrollView style={{ flex: 1, marginTop: 16 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
					{n ? (
						<Panel>
							{shown.map((s, i) => (
								<SittingRow key={i} testID={`capture-sit-${i}`} slot={s} kind={kind} now={now} late={isLate(s)} onPress={() => setSit(i)} />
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
									right={<UiIcon name="plus" size={24} color={ink} />}
									onPress={() => setUnfolded(true)}
								/>
							) : null}
						</Panel>
					) : gone ? (
						<StateBlock testID="capture-gone" mark={<EmptyMark size={64} />} title={t("All sessions removed")} text={t("Type a count to plan again")} />
					) : null}
					{late && dueAt ? (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 4 }} accessibilityRole="alert">
							<UiIcon name="warn" size={24} color={lateInk} />
							<T style={{ flex: 1, color: lateInk }}>{t("{n} sessions after the {day} deadline", { n: late, day: dayOf(dueAt) })}</T>
						</View>
					) : null}
				</ScrollView>
				<EditLine
					value={fix}
					hints={[
						t("evening"),
						t("only 3 sessions"),
						t("by Fri"),
						t("weekend afternoon"),
						t("90 min"),
						t("Sat 9:00-11:00"),
						t("at the library"),
						t("name study chapter 2"),
					]}
					tz={tz}
					onType={(x) => setFix(x)}
					onSubmit={(x) => x.trim() && void submit(`${sent.current.text}, ${x.trim()}`, sent.current.via)}
				/>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 }}>
					<GlassButton testID="capture-close" accessibilityLabel={t("Cancel")} icon={X} onPress={close} />
					<View style={{ flex: 1 }}>
						{action(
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
								disabled: gone,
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
							void clash.apply(ask, pick, confirmOne);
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
			t("Try again"),
			badge("exam", "offline"),
			two(
				cancel(),
				action(t("Try again"), () => void submit(sent.current.text, sent.current.via), { icon: "retry", primary: true, testID: "capture-retry" }),
			),
		);
	}
	if (outcome === "unclear") {
		return say(
			t("What task?"),
			t("Add a task name, like study maths"),
			badge("asg", "warn"),
			two(
				cancel(),
				action(t("Edit"), () => (setOutcome(null), setTyping(true)), { icon: "pencil", primary: true }),
			),
		);
	}
	if (outcome === "none") {
		return say(
			t("Couldn't read the photo"),
			t("Retake the whole page clearly"),
			badge("asg", "page"),
			two(
				cancel(),
				action(t("Retake"), () => void scan(false), { icon: "camera", primary: true }),
			),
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
	if (scanning && !photo) return layer(null);
	if (scanning) {
		return layer(
			<>
				{title(t("Reading the photo"))}
				<PhotoCard uri={photo ?? undefined} />
				<View style={{ marginTop: 16 }}>{cancel()}</View>
			</>,
		);
	}
	if (busy) {
		return layer(
			<>
				{title(t("Reading"))}
				<View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16 }}>
					<SpinKoi size={64} />
					<T v="t3" className="text-center" style={{ opacity: 0.45 }}>
						{draft}
					</T>
				</View>
				{cancel()}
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
			<>
				{title(t("Listening"))}
				<View style={{ flex: 1, justifyContent: "center", gap: 16 }}>
					<Wave level={level} />
					<Text style={{ fontFamily: "Geist-SemiBold", fontSize: 30, lineHeight: 42, letterSpacing: -0.3, color: ink, textAlign: "center" }}>{draft}</Text>
					{offlineRow}
				</View>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
					<GlassButton testID="capture-close" accessibilityLabel={t("Cancel")} icon={X} onPress={() => (stop(), close())} />
					<View style={{ flex: 1 }}>
						{/* Stopping ends the session; its end event reads the words once (useDictation `onSpoken`). */}
						{action(t("Preview"), stop, { icon: "check", primary: true, testID: "capture-voice-done", disabled: !draft.trim() })}
					</View>
				</View>
			</>,
		);
	}

	const send = () => {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
		void submit(draft);
	};
	return (
		<View style={{ flex: 1 }}>
			<Pressable accessibilityLabel={t("Cancel")} onPress={close} style={StyleSheet.absoluteFill}>
				<Dim dark={dark} />
			</Pressable>
			<View
				pointerEvents="box-none"
				style={{ flex: 1, paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: kb ? kb + 8 : 30, justifyContent: "flex-end" }}
			>
				<View style={{ marginTop: 12, gap: 12 }}>
					{offlineRow}
					<Glass radius={34} clear style={{ minHeight: 68, flexDirection: "row", alignItems: "flex-end", paddingVertical: 6, paddingLeft: 8, paddingRight: 6 }}>
						<Pressable
							testID="capture-scan"
							accessibilityRole="button"
							accessibilityLabel={t("Snap a schedule")}
							onPress={() => void scan(false)}
							onLongPress={() => void scan(true)}
							style={{ width: 48, height: 48, marginBottom: 4, alignItems: "center", justifyContent: "center" }}
						>
							<UiIcon name="camera" size={26} color={ink} />
						</Pressable>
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
								fontFamily: "Geist-Medium",
								fontSize: 19,
								lineHeight: 25,
								color: ink,
								...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
							}}
						/>
						<Pressable
							testID="capture-send"
							accessibilityRole="button"
							accessibilityLabel={t("Preview")}
							disabled={!draft.trim()}
							onPress={send}
							style={{
								width: 56,
								height: 56,
								borderRadius: 28,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: token(dark, "primary"),
								opacity: draft.trim() ? 1 : 0.4,
							}}
						>
							<UiIcon name="up" size={28} strokeWidth={2} color={token(dark, "primaryForeground")} />
						</Pressable>
					</Glass>
				</View>
			</View>
		</View>
	);
}
