import { zonedDate, zonedNow } from "@/core";
import type { IntegrationProvider, IntegrationStatus, Session } from "@/shared";
import { addDays, differenceInCalendarDays, startOfDay, startOfMonth } from "date-fns";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { listIntegrations } from "@/api/integrations";
import { completeSession, continueSession } from "@/api/tasks";
import { EmptyMark, ErrorMark, OfflineMark } from "@/components/brand/state-marks";
import { DayPage } from "@/components/home/day-page";
import { DayStrip } from "@/components/home/day-strip";
import { Dock, TodayPill } from "@/components/home/dock";
import { EditSheet } from "@/components/home/edit-sheet";
import { ExamLine } from "@/components/home/exam-strip";
import { LmsSheet } from "@/components/home/lms-sheet";
import { T } from "@/components/home/t";
import { OfflineIndicator } from "@/components/offline-indicator";
import { Banner } from "@/components/ui/banner";
import { DayHead } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { StateBlock } from "@/components/ui/state-block";
import { useToast } from "@/components/ui/toast";
import { TopBar } from "@/components/ui/top-bar";
import { useCalendarSessions } from "@/hooks/use-calendar-sessions";
import { useLanguage } from "@/hooks/use-language";
import { useNow } from "@/hooks/use-now";
import { useRemoveSessions } from "@/hooks/use-remove-sessions";
import { useSiblingSessions } from "@/hooks/use-sibling-sessions";
import { useUserStore } from "@/hooks/use-user-store";
import { selectOffline, useConnectivity } from "@/lib/connectivity";
import { filterHidden, useHidden } from "@/lib/hidden-sessions";
import { dueRows, isDueRow, withDueRows } from "@/lib/home/due-rows";
import { kindOf } from "@/lib/home/kind";
import { hhmm, nowState } from "@/lib/home/now";
import { t, weekdayShort } from "@/lib/i18n";
import { dateKey, getMonthGridDays, groupSessionsByDate } from "@/lib/month-date-math";
import { DURATION, timeTo, useReducedMotion } from "@/lib/motion";
import { usePreferences } from "@/lib/preferences";
import { getCachedSavedAt } from "@/lib/session-cache";
import { isCompletable } from "@/lib/session-complete";
import { studentIdOf } from "@/lib/student-id";

const wdm = (d: Date) => `${weekdayShort(d)} ${d.getDate()}/${d.getMonth() + 1}`;

/** A day's rows while it loads: time, badge and two lines (mockups/home.html `skel`). */
function SkeletonRows() {
	return (
		<View className="overflow-hidden rounded-[28px] bg-glass">
			{[70, 55, 62, 48].map((w) => (
				<View key={w} className="min-h-[76px] flex-row items-center gap-[10px] border-t border-line py-[10px] pl-4 pr-1 first:border-t-0">
					<Skeleton style={{ width: 52, height: 40 }} />
					<Skeleton className="rounded-full" style={{ width: 40, height: 40 }} />
					<View className="flex-1 gap-2">
						<Skeleton style={{ width: `${w}%`, height: 18 }} />
						<Skeleton style={{ width: "40%", height: 14 }} />
					</View>
				</View>
			))}
		</View>
	);
}

/** A swipe past 60 points turns the page: left is forward. */
const swipe = (turn: (dir: 1 | -1) => void) =>
	Gesture.Pan()
		.activeOffsetX([-20, 20])
		.failOffsetY([-15, 15])
		.onEnd((e) => {
			if (Math.abs(e.translationX) > 60) runOnJS(turn)(e.translationX < 0 ? 1 : -1);
		});

export default function HomeScreen() {
	useLanguage();
	const insets = useSafeAreaInsets();
	const router = useRouter();
	const reduce = useReducedMotion();
	const { toast } = useToast();
	const remove = useRemoveSessions();
	const { prefs } = usePreferences();
	const tz = prefs.timezone;
	const now = useNow();
	const today = startOfDay(zonedNow(tz));
	const user = useUserStore((s) => s.user);
	const offline = useConnectivity(selectOffline);
	const { date: dateParam, edit } = useLocalSearchParams<{ date?: string; edit?: string }>();

	const [selected, setSelected] = useState(() => (dateParam ? startOfDay(zonedDate(dateParam, tz)) : today));
	// Tabs stay mounted, so a new `date` param must move the selection here.
	useEffect(() => {
		if (dateParam) setSelected(startOfDay(zonedDate(dateParam, tz)));
	}, [dateParam, tz]);
	const [view, setView] = useState<"week" | "month">("week");
	const [completing, setCompleting] = useState<string | null>(null);
	// Sessions moved in this run: tagged until the app restarts.
	const [moved, setMoved] = useState<Set<string>>(() => new Set());
	const [editing, setEditing] = useState<Session | null>(null);
	const [preview, setPreview] = useState<Session[] | null>(null);
	// null until the first read; a failed read prompts for nothing.
	const [accounts, setAccounts] = useState<IntegrationStatus[] | null>(null);
	const [connecting, setConnecting] = useState<IntegrationProvider | null>(null);

	useEffect(() => {
		listIntegrations()
			.then(setAccounts)
			.catch(() => setAccounts([]));
	}, []);
	const unlinked = (provider: IntegrationProvider) => accounts?.some((i) => i.provider === provider && !i.connected) ?? false;

	// Stable by value: the hook refetches whenever these Dates change identity.
	const monthMs = startOfMonth(selected).getTime();
	const monthDate = useMemo(() => new Date(monthMs), [monthMs]);
	const grid = useMemo(() => getMonthGridDays(monthDate), [monthDate]);
	// The grid and a week each side, so neighbour weeks have their load dots.
	const from = useMemo(() => addDays(grid[0], -7), [grid]);
	const to = useMemo(() => addDays(grid[grid.length - 1], 7), [grid]);
	const { sessions, busy, failed, monthKey, reload } = useCalendarSessions({ monthDate, from, to, today, tz, offline });
	const span = useSiblingSessions(today, sessions !== null);

	const overlay = (list: Session[]) => (preview ? list.map((s) => preview.find((p) => p.id === s.id) ?? s) : list);
	// A deleted row leaves at once; the server delete waits out the Undo.
	const hidden = useHidden();
	const shown = useMemo(() => filterHidden(overlay(sessions ?? [])), [sessions, preview, hidden]);
	// The window wins over the wider span for the same session.
	const all = useMemo(
		() => filterHidden(overlay([...new Map([...span, ...(sessions ?? [])].map((s) => [s.id, s])).values()])),
		[span, sessions, preview, hidden],
	);
	const byDay = useMemo(() => groupSessionsByDate(shown, tz), [shown, tz]);

	// Due rows are drawn from deadlines and kept out of byDay, all and the now card.
	const dueByDay = useMemo(() => groupSessionsByDate(dueRows(all), tz), [all, tz]);
	const dayItems = (day: Date) => withDueRows(byDay.get(dateKey(day)) ?? [], dueByDay.get(dateKey(day)));
	const items = dayItems(selected);
	const exam = useMemo(
		() =>
			all
				.filter((s) => s.type === "EXAM" && s.scheduledStartTime && Date.parse(s.scheduledStartTime) >= now.getTime())
				.sort((a, b) => Date.parse(a.scheduledStartTime ?? "") - Date.parse(b.scheduledStartTime ?? ""))[0] ?? null,
		[all, now],
	);
	const prepOf = exam ? all.filter((s) => s.prepForSessionId === exam.id) : [];
	const examStart = exam?.scheduledStartTime ? zonedDate(exam.scheduledStartTime, tz) : null;
	const run = useMemo(() => nowState(byDay.get(dateKey(today)) ?? [], zonedNow(tz), tz), [byDay, today, tz, now]);
	const isToday = dateKey(selected) === dateKey(today);

	// Another screen opens a session here: `edit` is its id, read once.
	useEffect(() => {
		if (!edit) return;
		const hit = all.find((s) => s.id === edit);
		if (!hit) return;
		setEditing(hit);
		router.setParams({ edit: undefined });
	}, [edit, all, router]);

	// The page slides the way time runs, from 56 points at .3 opacity.
	const slide = useSharedValue(0);
	const fade = useSharedValue(1);
	const prev = useRef(selected);
	useEffect(() => {
		const dir = selected >= prev.current ? 1 : -1;
		prev.current = selected;
		if (reduce) return;
		slide.value = dir * 56;
		fade.value = 0.3;
		slide.value = timeTo(0, false, 220);
		fade.value = timeTo(1, false, 220);
	}, [selected, reduce, slide, fade]);
	const slideStyle = useAnimatedStyle(() => ({ transform: [{ translateX: slide.value }], opacity: fade.value }));

	const turnDay = (dir: 1 | -1) => setSelected((d) => (view === "month" ? new Date(d.getFullYear(), d.getMonth() + dir, 1) : addDays(d, dir)));
	const pageSwipe = useMemo(() => swipe(turnDay), [view]);

	const fail = () => toast({ title: t("Couldn't save"), description: t("Try again."), variant: "destructive" });
	const markDone = async (session: Session) => {
		if (completing) return;
		if (!isCompletable(session, new Date(), tz)) return toast({ title: t("Too late to tick off"), description: t("Tick tasks by the next day.") });
		setCompleting(session.id);
		try {
			await completeSession(session.id);
			void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
		} catch {
			fail();
		} finally {
			setCompleting(null);
		}
	};
	const keepGoing = async (session: Session) => {
		try {
			const { session: cut, followUp } = await continueSession(session.id);
			setMoved((m) => new Set([...m, followUp.id]));
			const cutEnd = zonedDate(cut.scheduledStartTime ?? session.scheduledStartTime ?? now, tz);
			cutEnd.setMinutes(cutEnd.getMinutes() + cut.durationMinutes);
			const next = zonedDate(followUp.scheduledStartTime ?? cut.scheduledStartTime ?? now, tz);
			toast({
				title: t("We moved the rest"),
				variant: "success",
				icon: "calendar-clock",
				times: { from: hhmm(cutEnd), to: dateKey(next) === dateKey(today) ? hhmm(next) : `${wdm(next)} ${hhmm(next)}` },
			});
			void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
		} catch {
			fail();
		}
	};

	const dayName = isToday ? t("Today") : dateKey(selected) === dateKey(addDays(today, 1)) ? t("Tomorrow") : wdm(selected);
	const title = view === "month" ? t("Month {n}", { n: selected.getMonth() + 1 }) : dayName;
	const saved = getCachedSavedAt(monthKey);
	const page =
		sessions === null && (failed || offline) ? (
			offline ? (
				<StateBlock testID="home.state" mark={<OfflineMark size={64} />} title={t("You're offline")} />
			) : (
				<StateBlock testID="home.state" mark={<ErrorMark size={64} />} title={t("Couldn't load")} action={{ label: t("Try again"), onPress: reload }} />
			)
		) : busy ? (
			<SkeletonRows />
		) : (
			<DayPage
				day={selected}
				isToday={isToday}
				items={items}
				siblings={all}
				tz={tz}
				now={now}
				run={run}
				moved={moved}
				onOpen={setEditing}
				onDone={markDone}
				onRemove={(s) => remove([s.id], () => {}, s.title)}
				onContinue={keepGoing}
			/>
		);

	return (
		<View className="flex-1">
			<ScrollView className="flex-1" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: insets.top + 4, paddingBottom: isToday ? 150 : 170 }}>
				<TopBar title={title} onTitle={() => setView((v) => (v === "week" ? "month" : "week"))} end={<OfflineIndicator dayKey={dateKey(selected)} />} />
				<DayStrip view={view} selected={selected} today={today} byDay={byDay} onPick={(d) => setSelected(d)} />

				{view === "week" && exam && examStart ? (
					<ExamLine
						testID="exam-strip"
						title={exam.title}
						daysLeft={differenceInCalendarDays(examStart, today)}
						done={prepOf.filter((s) => s.completedAt).length}
						total={prepOf.length}
						onPress={() => setEditing(exam)}
					/>
				) : null}

				{(failed || offline) && sessions !== null ? (
					<View className="mt-3">
						{offline ? (
							<Banner icon="offline" kind="task" title={t("You're offline")} body={t("Showing saved days")} />
						) : (
							<Banner
								icon="warn"
								kind="exam"
								title={t("Couldn't refresh your calendar")}
								body={saved ? t("Updated at {time}", { time: hhmm(new Date(saved)) }) : undefined}
								action={t("Try again")}
								onAction={reload}
							/>
						)}
					</View>
				) : null}

				{view === "month" ? (
					<View style={{ marginTop: -1.5 }}>
						<DayHead name={dayName} date={isToday ? wdm(selected) : ""} right={t("{count} items", { count: items.filter((s) => !isDueRow(s)).length })} />
					</View>
				) : null}
				<GestureDetector gesture={pageSwipe}>
					<Animated.View
						style={[
							{ marginTop: view === "month" ? (isToday && run.kind === "run" && ["task", "study"].includes(kindOf(run.session)) ? 11.5 : 0) : 12 },
							slideStyle,
						]}
					>
						{page}
						{view === "week" && !busy && sessions !== null ? (
							<View
								pointerEvents="none"
								accessibilityElementsHidden
								importantForAccessibility="no-hide-descendants"
								style={{ position: "absolute", top: 0, left: "100%", width: "100%", marginLeft: 8 }}
							>
								<DayPage
									day={addDays(selected, 1)}
									isToday={false}
									items={dayItems(addDays(selected, 1))}
									siblings={all}
									tz={tz}
									now={now}
									run={run}
									moved={moved}
									onOpen={() => {}}
									onDone={() => {}}
									onRemove={() => {}}
									onContinue={() => {}}
								/>
							</View>
						) : null}
					</Animated.View>
				</GestureDetector>

				{view === "week" && unlinked("PORTAL") ? (
					<View className="mt-3">
						<Banner
							icon="book"
							kind="lec"
							title={t("Online not connected")}
							body={t("Connect to see classes and exams")}
							action={t("Connect Online")}
							onAction={() => setConnecting("PORTAL")}
						/>
					</View>
				) : null}
				{view === "week" && unlinked("LMS") ? (
					<View className="mt-3">
						<Banner
							icon="page"
							kind="asg"
							title={t("LMS not connected")}
							body={t("Connect to see due dates")}
							action={t("Connect LMS")}
							onAction={() => setConnecting("LMS")}
						/>
					</View>
				) : null}
			</ScrollView>

			<Dock onOpen={(mode) => router.push({ pathname: "/create", params: { mode } } as never)} />
			{isToday ? null : <TodayPill ahead={selected > today} onPress={() => setSelected(today)} />}

			{editing ? (
				<EditSheet
					session={editing}
					sessions={all}
					tz={tz}
					now={now}
					onPreview={setPreview}
					onClose={(ids) => {
						setEditing(null);
						setPreview(null);
						if (ids?.length) setMoved((m) => new Set([...m, ...ids]));
					}}
				/>
			) : null}
			{connecting ? (
				<LmsSheet
					provider={connecting}
					studentId={studentIdOf(user?.email) ?? ""}
					onClose={() => setConnecting(null)}
					onConnected={(status) => {
						setAccounts((list) => (list ?? []).map((i) => (i.provider === status.provider ? status : i)));
						toast(t("Connected"), "success");
					}}
				/>
			) : null}
		</View>
	);
}
