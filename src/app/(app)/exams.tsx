import { zonedDate, zonedNow } from "@/core";
import type { Session } from "@/shared";
import { addDays, differenceInCalendarDays, startOfDay } from "date-fns";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { listIntegrations } from "@/api/integrations";
import { listSessionsSpan } from "@/api/tasks";
import { KoiMark } from "@/components/brand/koi";
import { SpinKoi } from "@/components/brand/spin-koi";
import { ErrorMark } from "@/components/brand/state-marks";
import { ExamLine } from "@/components/home/exam-strip";
import { Banner } from "@/components/ui/banner";
import { DayHead } from "@/components/ui/panel";
import { StateBlock } from "@/components/ui/state-block";
import { BackHeader } from "@/components/ui/top-bar";
import { useLanguage } from "@/hooks/use-language";
import { useNow } from "@/hooks/use-now";
import { filterHidden, useHidden } from "@/lib/hidden-sessions";
import { hhmm } from "@/lib/home/now";
import { t, wdm } from "@/lib/i18n";
import { APPEAR, LEAVE } from "@/lib/motion";
import { usePreferences } from "@/lib/preferences";
import { latestOnly, subscribeToSessionMutations } from "@/lib/session-cache";

/** Exams of the term: coming ones soonest first, then the taken ones latest first, each with its prep sittings. Each is one line, as on home. */
export default function ExamsScreen() {
	useLanguage();
	const insets = useSafeAreaInsets();
	const router = useRouter();
	const { prefs } = usePreferences();
	const tz = prefs.timezone;
	const now = useNow();
	const today = startOfDay(zonedNow(tz));
	const todayMs = today.getTime();
	const [sessions, setSessions] = useState<Session[] | null>(null);
	const [failed, setFailed] = useState(false);
	// Exams come only from Online: without it the empty state says how to get them.
	const [portal, setPortal] = useState(true);
	// Tabs stay mounted: read it again on the way back from connecting.
	useFocusEffect(
		useCallback(() => {
			listIntegrations()
				.then((list) => setPortal(list.some((i) => i.provider === "PORTAL" && i.connected)))
				.catch(() => {});
		}, []),
	);

	const load = useCallback(() => {
		const day = new Date(todayMs);
		return listSessionsSpan(addDays(day, -120), addDays(day, 120))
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

	const hidden = useHidden();
	const [exams, taken] = useMemo(() => {
		const at = (s: Session) => Date.parse(s.scheduledStartTime ?? "");
		const all = filterHidden(sessions ?? []).filter((s) => s.type === "EXAM" && s.scheduledStartTime);
		return [all.filter((s) => at(s) >= now.getTime()).sort((a, b) => at(a) - at(b)), all.filter((s) => at(s) < now.getTime()).sort((a, b) => at(b) - at(a))];
	}, [sessions, now, hidden]);
	const strip = (exam: Session, past = false) => {
		const start = zonedDate(exam.scheduledStartTime as string, tz);
		const prep = (sessions ?? []).filter((s) => s.prepForSessionId === exam.id);
		return (
			<View key={exam.id}>
				<ExamLine
					title={exam.title}
					when={`${wdm(start)}, ${hhmm(start)}`}
					daysLeft={past ? undefined : differenceInCalendarDays(start, today)}
					done={prep.filter((s) => s.completedAt).length}
					total={prep.length}
					onPress={() => router.navigate({ pathname: "/(app)", params: { date: exam.scheduledStartTime as string, edit: exam.id } } as never)}
				/>
			</View>
		);
	};

	const back = () => (router.canGoBack() ? router.back() : router.replace("/(app)" as never));

	return (
		<View className="flex-1">
			<View className="px-4" style={{ paddingTop: insets.top + 4 }}>
				<BackHeader title={t("Exams")} backLabel={t("Back")} onBack={back} />
			</View>
			{sessions === null || exams.length + taken.length === 0 ? (
				<Animated.View key={sessions === null && !failed ? "wait" : "state"} entering={APPEAR} pointerEvents="box-none" className="absolute inset-0 items-center justify-center px-6" style={{ paddingBottom: 20 }}>
					{sessions === null ? (
						failed ? (
							<StateBlock testID="exams.state" mark={<ErrorMark size={64} />} title={t("Couldn't load")} text={t("Zenflow is having trouble. Try again shortly.")} action={{ label: t("Try again"), onPress: load }} />
						) : (
							<SpinKoi size={72} />
						)
					) : (
						<StateBlock
							testID="exams.state"
							mark={<KoiMark size={64} />}
							title={t("No exams yet")}
							text={t(portal ? "Exams show up here once synced" : "Connect Online to see your exams")}
							action={portal ? undefined : { label: t("Connect Online"), onPress: () => router.push("/settings?focus=dlu" as never) }}
						/>
					)}
				</Animated.View>
			) : (
				<Animated.View entering={APPEAR} style={{ flex: 1 }}>
					<ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}>
						{failed ? (
							<Animated.View entering={APPEAR} exiting={LEAVE} className="mt-3">
								<Banner icon="warn" kind="danger" title={t("Couldn't refresh your calendar")} action={t("Try again")} onAction={load} />
							</Animated.View>
						) : null}
						<View className="mt-3 gap-3">{exams.map((e) => strip(e))}</View>
						{taken.length ? <DayHead name={t("Exams taken")} /> : null}
						<View className="gap-3">{taken.map((e) => strip(e, true))}</View>
					</ScrollView>
				</Animated.View>
			)}
		</View>
	);
}
