import { zonedNow } from "@/core";
import type { Session } from "@/shared";
import { addDays, startOfDay } from "date-fns";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { completeSession, listSessionsSpan, searchSessions } from "@/api/tasks";
import { SpinKoi } from "@/components/brand/spin-koi";
import { EmptyMark, ErrorMark } from "@/components/brand/state-marks";
import { useMicNotices } from "@/components/home/edit-line";
import { SessionRow } from "@/components/home/session-row";
import { UiIcon } from "@/components/Icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DayHead, ListRow, Panel } from "@/components/ui/panel";
import { StateBlock } from "@/components/ui/state-block";
import { Text } from "@/components/ui/text";
import { useToast } from "@/components/ui/toast";
import { BackHeader } from "@/components/ui/top-bar";
import { useDictation } from "@/hooks/use-dictation";
import { useLanguage } from "@/hooks/use-language";
import { useNow } from "@/hooks/use-now";
import { useRecentSearches } from "@/hooks/use-recent-searches";
import { dayLabel } from "@/lib/day-label";
import { found, type Hit, hitsOf, parse } from "@/lib/find";
import { filterHidden, useHidden } from "@/lib/hidden-sessions";
import { isDueMark, itemMeta } from "@/lib/home/kind";
import { hhmm } from "@/lib/home/now";
import { t } from "@/lib/i18n";
import { APPEAR, LEAVE } from "@/lib/motion";
import { goToCalendar, safeBack } from "@/lib/nav";
import { token, toRgba } from "@/lib/palette/theme";
import { usePreferences } from "@/lib/preferences";
import { searchKind } from "@/lib/search";
import { latestOnly, subscribeToSessionMutations } from "@/lib/session-cache";
import { isClosed } from "@/lib/session-complete";
import { useColorScheme } from "@/lib/useColorScheme";

const noop = () => {};
/** Rows drawn at once; "Show more" adds as many again. */
const PAGE = 30;
/** Filter words `parse` reads, offered before the first search. */
const TRY = ["search.try.exam", "search.try.due", "search.try.done"];

/** Find a task, class or exam by name, a date or a status. Typed words are matched by the server on any date, after a pause. Filter cues (exam, due, done, repeat) run on the device over the last 60 days and the next 120. */
export default function SearchScreen() {
	const lang = useLanguage();
	const insets = useSafeAreaInsets();
	const router = useRouter();
	const { isDarkColorScheme } = useColorScheme();
	const soft = token(isDarkColorScheme, "mutedForeground");
	const { prefs } = usePreferences();
	const tz = prefs.timezone;
	const { toast } = useToast();
	const todayMs = startOfDay(zonedNow(tz)).getTime();
	const tick = useNow();
	const now = useMemo(() => zonedNow(tz).getTime(), [tz, tick]);
	const [query, setQuery] = useState("");
	const draftRef = useRef("");
	const [sessions, setSessions] = useState<Session[] | null>(null);
	const [failed, setFailed] = useState(false);
	const [limit, setLimit] = useState(PAGE);
	const { recent, remember } = useRecentSearches();

	const changeQuery = (text: string) => {
		draftRef.current = text;
		setQuery(text);
		setLimit(PAGE);
	};
	// Hold or tap the mic: the words go into the field as they are heard.
	const { micHold, micRelease, listening } = useDictation({
		draftRef,
		setDraft: changeQuery,
		setTyping: noop,
		...useMicNotices(),
		tz,
		onSpoken: noop,
	});

	const load = useCallback(() => {
		const day = new Date(todayMs);
		return listSessionsSpan(addDays(day, -60), addDays(day, 120))
			.then((list) => {
				setSessions(list);
				setFailed(false);
			})
			.catch(() => setFailed(true));
	}, [todayMs]);
	// Subscribed only while shown: focus reloads anyway.
	useFocusEffect(
		useCallback(() => {
			const run = latestOnly(load);
			run();
			return subscribeToSessionMutations(run);
		}, [load]),
	);

	// The field takes the key first; the matching and the rows follow in an interruptible render.
	const term = useDeferredValue(query);
	const q = useMemo(() => parse(term), [term]);
	const wordsKey = q.words.join(" ");
	const byWords = wordsKey !== "";
	// Words go to the server 250 ms after the last key; the rows are kept with the words they answer.
	const [reply, setReply] = useState<{ key: string; rows: Session[] | null; failed: boolean }>({ key: "", rows: null, failed: false });
	const seek = useCallback(() => {
		searchSessions(wordsKey)
			.then((rows) => setReply((r) => (r.key === wordsKey ? { key: wordsKey, rows, failed: false } : r)))
			.catch(() => setReply((r) => (r.key === wordsKey ? { ...r, failed: true } : r)));
	}, [wordsKey]);
	useEffect(() => {
		if (!byWords) return;
		const id = setTimeout(() => {
			setReply((r) => (r.key === wordsKey ? r : { key: wordsKey, rows: null, failed: false }));
			seek();
		}, 250);
		return () => clearTimeout(id);
	}, [byWords, wordsKey, seek]);
	useEffect(() => (byWords ? subscribeToSessionMutations(seek) : undefined), [byWords, seek]);

	const mine = byWords && reply.key === wordsKey ? reply : { rows: null, failed: false };
	const rows = byWords ? mine.rows : sessions;
	const bad = byWords ? mine.failed : failed;
	const retry = byWords ? seek : load;
	const hidden = useHidden();
	const hs = useMemo(() => hitsOf(filterHidden(rows ?? []), tz), [rows, tz, hidden]);
	const typed = term.trim() !== "";
	const hits = useMemo(() => (typed ? found(hs, q, now, byWords).flatMap((g) => g.xs) : []), [typed, hs, q, now, byWords]);
	// The last results stay up until the next ones land, so typing does not flash the spinner.
	const pending = typed && rows === null && !bad;
	const last = useRef<{ hits: Hit[]; rows: Session[] }>({ hits: [], rows: [] });
	if (!pending) last.current = { hits, rows: rows ?? [] };
	const shown = last.current;

	const finish = (id: string) => {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
		const swap = (prev: Session[] | null, done: Session) => prev?.map((s) => (s.id === id ? done : s)) ?? prev;
		completeSession(id)
			.then((done) => {
				setSessions((prev) => swap(prev, done));
				setReply((r) => ({ ...r, rows: swap(r.rows, done) }));
			})
			.catch(() => toast({ title: t("Couldn't save"), description: t("Try again."), variant: "destructive" }));
	};

	const row = (x: Hit) => {
		const s = x.session;
		const done = s.completedAt != null;
		const finishable = s.type === "TASK" || s.type === "ASSIGNMENT";
		const closed = finishable && isClosed(s, new Date(), tz);
		const kind = searchKind(s);
		const meta = itemMeta(s, shown.rows, tz);
		return (
			<SessionRow
				key={s.id}
				kind={kind}
				title={s.title}
				meta={[dayLabel(new Date(x.start), new Date(now)).replace(", ", " "), meta && meta[0].toLowerCase() + meta.slice(1)].filter(Boolean).join(", ")}
				start={hhmm(new Date(x.start))}
				end={isDueMark(s) ? t("Due") : hhmm(new Date(x.end))}
				state={done ? "done" : !finishable && x.end < now ? "past" : ""}
				closed={closed}
				onOpen={() => goToCalendar(router, { date: s.scheduledStartTime ?? new Date(x.start).toISOString(), edit: s.id })}
				onDone={() => {
					if (closed) toast({ title: t("Too late to tick off"), description: t("Tick tasks by the next day."), variant: "warning" });
					else if (finishable && !done) finish(s.id);
				}}
			/>
		);
	};

	// Rebuilt only when the rows change, not on every key.
	// eslint-disable-next-line react-hooks/exhaustive-deps -- `row` is new every render; these are what it draws
	const list = useMemo(() => shown.hits.slice(0, limit).map(row), [shown.hits, shown.rows, limit, tz, now, lang]);

	return (
		<View className="flex-1">
			<ScrollView
				keyboardShouldPersistTaps="handled"
				keyboardDismissMode="on-drag"
				automaticallyAdjustKeyboardInsets
				contentContainerStyle={{ paddingHorizontal: 16, paddingTop: insets.top + 4, paddingBottom: insets.bottom + 24 }}
			>
				<BackHeader title={t("Find")} backLabel={t("Back")} onBack={() => safeBack(router)} />
				<View className="relative mt-3">
					<Input
						value={query}
						onChangeText={changeQuery}
						onSubmitEditing={() => remember(query)}
						onBlur={() => remember(query)}
						returnKeyType="search"
						placeholder={t("Task or course name")}
						autoCorrect={false}
						accessibilityLabel={t("Search")}
						className="pl-[58px] pr-[67px]"
					/>
					<View pointerEvents="none" className="absolute inset-y-0 left-[22px] justify-center">
						<UiIcon name="search" size={24} color={soft} />
					</View>
					<View className="absolute inset-y-0 right-[7px] justify-center">
						<Pressable accessibilityRole="button" accessibilityLabel={t("Speak")} onPressIn={micHold} onPressOut={micRelease} className="active:opacity-70"
						accessibilityState={{ selected: listening }}
						// TalkBack sends a click, not a press in and out.
						accessibilityActions={[{ name: "activate" }]}
						onAccessibilityAction={() => {
							micHold();
							micRelease();
						}}
						>
							<View
								style={{
									width: 48,
									height: 48,
									borderRadius: 24,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: token(isDarkColorScheme, "mint"),
									boxShadow: listening ? `0 0 0 6px ${toRgba([token(isDarkColorScheme, "mint"), 0.35])}` : undefined,
								}}
							>
								<UiIcon name="mic" size={26} color={token(isDarkColorScheme, "mintForeground")} />
							</View>
						</Pressable>
					</View>
				</View>

				{typed ? null : (
					<Animated.View entering={APPEAR} exiting={LEAVE}>
						<DayHead name={t(recent.length ? "Recent" : "Try searching")} />
						<Panel>
							{(recent.length ? recent.slice(0, 3) : TRY.map((k) => t(k))).map((r) => (
								<ListRow
									key={r}
									lead={<UiIcon name={recent.length ? "later" : "search"} size={24} color={soft} />}
									title={r}
									onPress={() => changeQuery(r)}
								/>
							))}
						</Panel>
					</Animated.View>
				)}

				{pending && shown.hits.length === 0 ? (
					<Animated.View entering={APPEAR} exiting={LEAVE} style={{ marginTop: 32, alignItems: "center" }}>
						<SpinKoi size={72} />
					</Animated.View>
				) : null}
				{typed && rows === null && bad ? (
					<Animated.View entering={APPEAR} exiting={LEAVE} style={{ marginTop: 24 }}>
						<StateBlock
							testID="search.state"
							mark={<ErrorMark size={64} />}
							title={t("Couldn't load")}
							text={t("Zenflow is having trouble. Try again shortly.")}
							action={{ label: t("Try again"), onPress: retry }}
						/>
					</Animated.View>
				) : null}
				{typed && rows !== null && hits.length === 0 ? (
					<Animated.View entering={APPEAR} exiting={LEAVE} style={{ marginTop: 24 }}>
						<StateBlock testID="search.state" mark={<EmptyMark size={64} />} title={t("Nothing found")} text={t("Try another word")} />
					</Animated.View>
				) : null}

				{typed && shown.hits.length > 0 ? (
					<Animated.View entering={APPEAR} exiting={LEAVE}>
						<DayHead name={t("{n} results", { n: shown.hits.length })} />
						{/* Dimmed while these still answer the previous words. */}
						<View style={{ opacity: pending ? 0.5 : 1 }} accessibilityState={{ busy: pending }}>
							<Panel>{list}</Panel>
						</View>
						{shown.hits.length > limit ? (
							<Button variant="secondary" className="mt-3 w-full" onPress={() => setLimit((n) => n + PAGE)}>
								<Text>{t("Show more")}</Text>
							</Button>
						) : null}
					</Animated.View>
				) : null}
			</ScrollView>
		</View>
	);
}
