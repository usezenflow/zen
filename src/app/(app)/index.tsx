import { zonedDate, zonedNow } from "@/core";
import type { IntegrationProvider, IntegrationStatus, Session } from "@/shared";
import { addDays, differenceInCalendarDays, startOfDay, startOfMonth } from "date-fns";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { listIntegrations } from "@/api/integrations";
import { completeSession, continueSession } from "@/api/tasks";
import { kindOf } from "@/lib/home/kind";
import { KoiMark } from "@/components/brand/koi";
import { ErrorMark, OfflineMark } from "@/components/brand/state-marks";
import { DayPage } from "@/components/home/day-page";
import { DayStrip } from "@/components/home/day-strip";
import { Dock, TodayPill } from "@/components/home/dock";
import { EditSheet } from "@/components/home/edit-sheet";
import { ExamLine } from "@/components/home/exam-strip";
import { LmsSheet } from "@/components/home/lms-sheet";
import { WeekPager } from "@/components/home/week-pager";
import { OfflineIndicator } from "@/components/offline-indicator";
import { PROVIDER_LABEL } from "@/components/settings/dlu-account-status";
import { Banner } from "@/components/ui/banner";
import { DayHead } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { StateBlock } from "@/components/ui/state-block";
import { useToast } from "@/components/ui/toast";
import { TopBar } from "@/components/ui/top-bar";
import { useCalendarSessions } from "@/hooks/use-calendar-sessions";
import { isNewSitting, movedIds } from "@/hooks/use-edit-state";
import { useLanguage } from "@/hooks/use-language";
import { useNow } from "@/hooks/use-now";
import { useRemoveSessions } from "@/hooks/use-remove-sessions";
import { useSiblingSessions } from "@/hooks/use-sibling-sessions";
import { useUserStore } from "@/hooks/use-user-store";
import { selectOffline, useConnectivity } from "@/lib/connectivity";
import { filterHidden, useHidden } from "@/lib/hidden-sessions";
import { dueRows, isDueRow, withDueRows } from "@/lib/home/due-rows";
import { hhmm, nowState } from "@/lib/home/now";
import { t, wdm } from "@/lib/i18n";
import { dateKey, getMonthGridDays, groupSessionsByDate } from "@/lib/month-date-math";
import { APPEAR, LEAVE } from "@/lib/motion";
import { usePreferences } from "@/lib/preferences";
import { getCachedSavedAt } from "@/lib/session-cache";
import { isCompletable } from "@/lib/session-complete";
import { studentIdOf } from "@/lib/student-id";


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

export default function HomeScreen() {
	const lang = useLanguage();
	const insets = useSafeAreaInsets();
	const router = useRouter();
	const { toast } = useToast();
	const remove = useRemoveSessions();
	const { prefs } = usePreferences();
	const tz = prefs.timezone;
	const now = useNow();
	const todayMs = startOfDay(zonedNow(tz)).getTime();
	const today = useMemo(() => new Date(todayMs), [todayMs]);
	const user = useUserStore((s) => s.user);
	const offline = useConnectivity(selectOffline);
	const { date: rawDate, edit } = useLocalSearchParams<{ date?: string; edit?: string }>();
	// A link can carry anything, and an invalid date throws when it is formatted.
	const dateParam = typeof rawDate === "string" && !Number.isNaN(Date.parse(rawDate)) ? rawDate : undefined;

	const [selected, setSelected] = useState(() => (dateParam ? startOfDay(zonedDate(dateParam, tz)) : today));
	// Tabs stay mounted, so a new `date` param must move the selection here.
	useEffect(() => {
		if (dateParam) setSelected(startOfDay(zonedDate(dateParam, tz)));
	}, [dateParam, tz]);
	const [view, setView] = useState<"week" | "month">("week");
	// A ref: two fast taps share one render, and only one may save.
	const completing = useRef(false);
	// Rows moved in this run and the start each had before; null for a new row.
	const [movedFrom, setMovedFrom] = useState<ReadonlyMap<string, string | null>>(() => new Map());
	const [editing, setEditing] = useState<Session | null>(null);
	const [preview, setPreview] = useState<Session[] | null>(null);
	// null until the first read; a failed read prompts for nothing.
	const [accounts, setAccounts] = useState<IntegrationStatus[] | null>(null);
	const [connecting, setConnecting] = useState<{ provider: IntegrationProvider; update: boolean } | null>(null);

	// Tabs stay mounted: read again on the way back, or an account connected in Settings still asks to be connected.
	useFocusEffect(
		useCallback(() => {
			listIntegrations()
				.then(setAccounts)
				.catch(() => setAccounts((old) => old ?? []));
		}, []),
	);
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

	// Sessions the sheet is about to add are in no list yet.
	const overlay = (list: Session[]) =>
		preview ? [...list.map((s) => preview.find((p) => p.id === s.id) ?? s), ...preview.filter((p) => isNewSitting(p.id))] : list;
	// A deleted row leaves at once; the server delete waits out the Undo.
	const hidden = useHidden();
	const shown = useMemo(() => filterHidden(overlay(sessions ?? [])), [sessions, preview, hidden]);
	// The window wins over the wider span for the same session.
	const all = useMemo(
		() => filterHidden(overlay([...new Map([...span, ...(sessions ?? [])].map((s) => [s.id, s])).values()])),
		[span, sessions, preview, hidden],
	);
	const byDay = useMemo(() => groupSessionsByDate(shown, tz), [shown, tz]);
	const moved = useMemo(() => movedIds(all, movedFrom), [all, movedFrom]);

	// Due rows are drawn from deadlines and kept out of byDay, all and the now card.
	const dueByDay = useMemo(() => groupSessionsByDate(dueRows(all), tz), [all, tz]);
	// The strip counts an assignment once on a day that holds both a sitting of it and its deadline.
	const stripByDay = useMemo(() => {
		const map = new Map(byDay);
		for (const [key, dues] of dueByDay) {
			const items = byDay.get(key) ?? [];
			map.set(key, withDueRows(items, dues.filter((d) => !items.some((s) => !s.completedAt && dueRows([s])[0]?.id === d.id))));
		}
		return map;
	}, [byDay, dueByDay]);
	// Nothing connected and nothing added: "a free day" would be wrong, so the page is the one next step.
	const blank = view === "week" && sessions !== null && unlinked("PORTAL") && unlinked("LMS") && all.every((s) => kindOf(s) === "hol");
	const dayItems = useCallback((day: Date) => withDueRows(byDay.get(dateKey(day)) ?? [], dueByDay.get(dateKey(day))), [byDay, dueByDay]);
	const count = dayItems(selected).filter((s) => !isDueRow(s)).length;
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

	const fail = () => toast({ title: t("Couldn't save"), description: t("Try again."), variant: "destructive" });
	const markDone = async (session: Session) => {
		if (completing.current) return;
		if (!isCompletable(session, new Date(), tz)) return toast({ title: t("Too late to tick off"), description: t("Tick tasks by the next day.") });
		completing.current = true;
		try {
			await completeSession(session.id);
			void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
		} catch {
			fail();
		} finally {
			completing.current = false;
		}
	};
	const keepGoing = async (session: Session) => {
		try {
			const { session: cut, followUp } = await continueSession(session.id);
			setMovedFrom((m) => new Map([...m, [followUp.id, null]]));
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
	// Handlers through a ref, so opening a sheet or picking a day draws no page again.
	const act = useRef({ remove, markDone, keepGoing, reload });
	act.current = { remove, markDone, keepGoing, reload };
	const noPortal = unlinked("PORTAL");
	const noLms = unlinked("LMS");
	const renderDay = useCallback(
		(day: Date) =>
		blank ? (
			<StateBlock
				testID="home.connect"
				mark={<KoiMark size={64} />}
				title={t("Online not connected")}
				text={t("Connect to see classes and exams")}
				action={{ label: t("Connect Online"), onPress: () => setConnecting({ provider: "PORTAL", update: false }) }}
				secondary={{ label: t("Connect LMS"), onPress: () => setConnecting({ provider: "LMS", update: false }) }}
			/>
		) : sessions === null && (failed || offline) ? (
			offline ? (
				<StateBlock testID="home.state" mark={<OfflineMark size={64} />} title={t("You're offline")} text={t("Check the network and try again.")} action={{ label: t("Try again"), onPress: () => act.current.reload() }} />
			) : (
				<StateBlock testID="home.state" mark={<ErrorMark size={64} />} title={t("Couldn't load")} text={t("Zenflow is having trouble. Try again shortly.")} action={{ label: t("Try again"), onPress: () => act.current.reload() }} />
			)
		) : busy || day < from || day > to ? (
			<SkeletonRows />
		) : (
			<Animated.View entering={APPEAR}>
				<DayPage
					day={day}
					isToday={dateKey(day) === dateKey(today)}
					items={dayItems(day)}
					siblings={all}
					tz={tz}
					now={now}
					run={run}
					moved={moved}
					onOpen={setEditing}
					onDone={(s) => void act.current.markDone(s)}
					onRemove={(s) => act.current.remove([s.id], () => {}, s.title)}
					onContinue={(s) => void act.current.keepGoing(s)}
				/>
				{/* Inside the page: below the pager they jumped to the new day's height and lay over the slide. */}
				{view === "week" && noPortal ? (
					<View className="mt-3">
						<Banner
							icon="book"
							kind="lec"
							title={t("Online not connected")}
							body={t("Connect to see classes and exams")}
							action={t("Connect Online")}
							onAction={() => setConnecting({ provider: "PORTAL", update: false })}
						/>
					</View>
				) : null}
				{view === "week" && noLms ? (
					<View className="mt-3">
						<Banner
							icon="page"
							kind="asg"
							title={t("LMS not connected")}
							body={t("Connect to see due dates")}
							action={t("Connect LMS")}
							onAction={() => setConnecting({ provider: "LMS", update: false })}
						/>
					</View>
				) : null}
			</Animated.View>
		),
		// `lang`: the strings inside are read when a page is drawn.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[lang, blank, sessions === null, failed, offline, busy, from, to, today, dayItems, all, tz, now, run, moved, view, noPortal, noLms],
	);

	return (
		<View className="flex-1">
			<ScrollView className="flex-1" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: insets.top + 4, flexGrow: 1 }}>
				<TopBar title={title} onTitle={() => setView((v) => (v === "week" ? "month" : "week"))} end={<OfflineIndicator dayKey={dateKey(selected)} glyph={false} />} />
				<DayStrip view={view} selected={selected} today={today} byDay={stripByDay} onPick={setSelected} />

				<WeekPager
					unit={view === "month" ? "monthDay" : "day"}
					at={selected}
					gap={16}
					onPage={setSelected}
					renderPage={renderDay}
					// Everything under the strip, edges and empty space included, swipes to another day.
					style={{ flexGrow: 1, marginHorizontal: -16, paddingHorizontal: 16, paddingBottom: isToday ? 150 : 170 }}
					above={
						<View style={{ marginBottom: view === "month" ? 0 : 12 }}>
							{view === "week" && exam && examStart ? (
								<Animated.View entering={APPEAR} className="mt-3">
									<ExamLine
										testID="exam-strip"
										title={exam.title}
										when={`${wdm(examStart)}, ${hhmm(examStart)}`}
										daysLeft={differenceInCalendarDays(examStart, today)}
										done={prepOf.filter((s) => s.completedAt).length}
										total={prepOf.length}
										onPress={() => setEditing(exam)}
									/>
								</Animated.View>
							) : null}

							{(failed || offline) && sessions !== null ? (
								<Animated.View entering={APPEAR} exiting={LEAVE} className="mt-3">
									{offline ? (
										<Banner icon="offline" kind="task" title={t("You're offline")} body={t("Showing saved days")} />
									) : (
										<Banner
											icon="warn"
											kind="danger"
											title={t("Couldn't refresh your calendar")}
											body={saved ? t("Updated at {time}", { time: hhmm(new Date(saved)) }) : undefined}
											action={t("Try again")}
											onAction={reload}
										/>
									)}
								</Animated.View>
							) : null}

							{accounts
								?.filter((i) => i.failing)
								.map(({ provider }) => (
									<Animated.View key={provider} entering={APPEAR} exiting={LEAVE} className="mt-3">
										<Banner
											icon="warn"
											kind="danger"
											title={t("{provider} needs a new password", { provider: PROVIDER_LABEL[provider] })}
											action={t("Enter again")}
											onAction={() => setConnecting({ provider, update: true })}
										/>
									</Animated.View>
								))}

							{view === "month" ? (
								<DayHead name={dayName} date={dayName === wdm(selected) ? undefined : wdm(selected)} right={count ? t("{count} items", { count }) : undefined} />
							) : null}
						</View>
					}
				/>
			</ScrollView>

			<Dock onOpen={(mode, from) => router.push({ pathname: "/create", params: from ? { mode, from } : { mode } } as never)} />
			{isToday ? null : <TodayPill ahead={selected > today} onPress={() => setSelected(today)} />}

			{editing ? (
				<EditSheet
					session={editing}
					sessions={all}
					tz={tz}
					now={now}
					onPreview={setPreview}
					// Moved twice, a row keeps the first start: undoing the second move leaves it moved.
					onMoved={(from) => setMovedFrom((m) => new Map([...from, ...m]))}
					onClose={() => {
						setEditing(null);
						setPreview(null);
					}}
				/>
			) : null}
			{connecting ? (
				<LmsSheet
					provider={connecting.provider}
					update={connecting.update}
					studentId={studentIdOf(user?.email) ?? ""}
					onClose={() => setConnecting(null)}
					onConnected={(status) => {
						setAccounts((list) => (list ?? []).map((i) => (i.provider === status.provider ? status : i)));
						toast(t(connecting.update ? "Password updated" : "Connected"), "success");
					}}
				/>
			) : null}
		</View>
	);
}
