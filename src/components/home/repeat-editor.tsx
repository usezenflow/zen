import { type EditFields, MAX_SERIES_ROWS, seriesWeekdays } from "@/shared";
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import Animated from "react-native-reanimated";
import { T } from "@/components/home/t";
import { Glass } from "@/components/ui/glass";
import { resolveTerm } from "@/lib/dlu/season";
import { clock, DAY1, minsText, plusDays, wdmOf, weekdayOf } from "@/lib/home/edit";
import { t } from "@/lib/i18n";
import { APPEAR } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { type SeriesWords, seriesDays } from "@/lib/series";
import { useColorScheme } from "@/lib/useColorScheme";
import { weekdayOfDay } from "@/zen/lib/nlu/reader/repeat";

type Rule = Pick<SeriesWords, "byday" | "start" | "until" | "count">;
/** Monday to Sunday, as JavaScript weekdays, with a day of each for its short name. */
const WEEK = [1, 2, 3, 4, 5, 6, 0].map((d, i) => ({ d, day: plusDays("2024-01-01", i) }));
/** Taps settle for this long, then go out as one change. */
const SETTLE_MS = 450;
/** Minutes a tap moves the time or the length, and the longest length taps reach. */
const STEP = 15;
const MAX_LEN = 480;
const words = (rule: Rule): SeriesWords => ({ scope: "following", stop: false, rest: "", ...rule });

/** A name, its value, and a minus and plus on either side of it. */
function StepRow({ name, value, onLess, onMore, testID }: { name: string; value: string; onLess?: () => void; onMore?: () => void; testID: string }) {
	const dark = useColorScheme().isDarkColorScheme;
	const side = (sign: "less" | "more", press?: () => void) => (
		<Pressable
			testID={`${testID}.${sign}`}
			accessibilityRole="button"
			accessibilityLabel={sign === "less" ? t("{name}, less", { name }) : t("{name}, more", { name })}
			accessibilityState={{ disabled: !press }}
			disabled={!press}
			onPress={press}
			className="active:opacity-70"
			style={{ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: token(dark, "btn"), opacity: press ? 1 : 0.4 }}
		>
			<T v="t2">{sign === "less" ? "−" : "+"}</T>
		</Pressable>
	);
	return (
		<View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 56 }}>
			<View style={{ flex: 1, minWidth: 0 }}>
				<T v="meta">{name}</T>
				<T testID={testID} w="semibold" style={{ fontVariant: ["tabular-nums"] }}>
					{value}
				</T>
			</View>
			{side("less", onLess)}
			{side("more", onMore)}
		</View>
	);
}

/**
 * A repeat by taps: its weekdays, start, end, count, time and length. `days` are its sittings; `from` is the first one a
 * change may touch. Every value on screen follows from the others at once ("2 weeks" shows its last day and count), and
 * the taps go out together once they settle. The line beside it says the same things in words.
 */
export function RepeatEditor({
	days,
	from,
	today,
	time,
	minutes,
	busy,
	onChange,
	onDirty,
}: {
	days: string[];
	from: string;
	today: string;
	/** Start, minutes of the day; null when the sittings are placed at different times. */
	time: number | null;
	minutes: number;
	/** Another read or save is on its way: the taps wait for it. */
	busy: boolean;
	/** Settles when the change is on screen or was refused; either way the values go back to `days`. */
	onChange(rule: Rule, fields: EditFields): Promise<void>;
	/** True from the first tap until its change is on screen, so nothing saves the plan without it. */
	onDirty: (dirty: boolean) => void;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const [rule, setRule] = useState<Rule>({});
	const [fields, setFields] = useState<EditFields>({});
	const draft = useRef({ rule, fields });
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const [due, setDue] = useState(false);
	const live = useRef(onChange);
	live.current = onChange;
	const send = () => {
		clearTimeout(timer.current);
		timer.current = undefined;
		setDue(false);
		const sent = draft.current;
		void live.current(sent.rule, sent.fields).finally(() => {
			// A tap made while the change was on its way stays.
			if (draft.current !== sent) return;
			draft.current = { rule: {}, fields: {} };
			setRule({});
			setFields({});
			onDirty(false);
		});
	};
	useEffect(() => {
		if (due && !busy) send();
	}, [due, busy]);
	// Closed before the taps settled: they still count.
	useEffect(() => () => void (timer.current && send()), []);
	const put = (r: Rule, f: EditFields = {}) => {
		void Haptics.selectionAsync().catch(() => {});
		draft.current = { rule: { ...draft.current.rule, ...r }, fields: { ...draft.current.fields, ...f } };
		setRule(draft.current.rule);
		setFields(draft.current.fields);
		clearTimeout(timer.current);
		onDirty(true);
		timer.current = setTimeout(() => setDue(true), SETTLE_MS);
	};

	const after = seriesDays(words(rule), days, from);
	const on = rule.byday ?? seriesWeekdays(days);
	const first = after[0] ?? from;
	const last = after[after.length - 1] ?? from;
	const n = after.length;
	const fits = (r: Rule) => {
		const len = seriesDays(words({ ...rule, ...r }), days, from).length;
		return len > 0 && len <= MAX_SERIES_ROWS;
	};
	/** `r` as a tap, or nothing when it would leave no sitting or too many. */
	const tap = (r: Rule) => (fits(r) ? () => put(r) : undefined);
	const near = (day: string, by: 1 | -1) => {
		let d = plusDays(day, by);
		while (on.length && !on.includes(weekdayOfDay(d))) d = plusDays(d, by);
		return d;
	};
	const begun = days[0] < today;
	const base = begun ? from : first;
	const at = fields.time ?? time;
	const len = fields.len ?? minutes;
	const ends: { key: string; label: string; until: string }[] = [
		{ key: "1w", label: t("1 week"), until: plusDays(base, 6) },
		{ key: "2w", label: t("2 weeks"), until: plusDays(base, 13) },
		{ key: "4w", label: t("4 weeks"), until: plusDays(base, 27) },
		{ key: "term", label: t("End of term"), until: resolveTerm(Date.parse(today)).end },
	];
	return (
		<Animated.View entering={APPEAR} testID="repeat" style={{ marginTop: 12 }}>
			<Glass radius={28} style={{ padding: 14, gap: 8 }}>
				{/* Into the card's padding: seven 44pt targets fit a 360pt phone. */}
				<View style={{ flexDirection: "row", marginHorizontal: -10 }}>
					{WEEK.map(({ d, day }) => {
						const picked = on.includes(d);
						const next = picked ? on.filter((x) => x !== d) : [...on, d];
						const press = next.length ? tap({ byday: next }) : undefined;
						return (
							<Pressable
								key={d}
								testID={`repeat.day.${d}`}
								accessibilityRole="checkbox"
								accessibilityLabel={weekdayOf(day)}
								accessibilityState={{ checked: picked, disabled: !press }}
								disabled={!press}
								onPress={press}
								className="active:opacity-70"
								style={{ flex: 1, height: 48, alignItems: "center", justifyContent: "center" }}
							>
								<View
									style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: token(dark, picked ? "foreground" : "btn") }}
								>
									<T v="meta" w="semibold" style={{ color: token(dark, picked ? "background" : "mutedForeground") }}>
										{weekdayOf(day)}
									</T>
								</View>
							</Pressable>
						);
					})}
				</View>
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
					{ends.map((e) => {
						const press = tap({ until: e.until, count: undefined });
						if (!press) return null;
						const picked = seriesDays(words({ ...rule, until: e.until, count: undefined }), days, from).join() === after.join();
						return (
							<Pressable
								key={e.key}
								testID={`repeat.end.${e.key}`}
								accessibilityRole="button"
								accessibilityLabel={t("Repeat for {length}", { length: e.label })}
								accessibilityState={{ selected: picked }}
								onPress={press}
								className="active:opacity-70"
								style={{ minHeight: 48, paddingHorizontal: 16, borderRadius: 24, justifyContent: "center", backgroundColor: token(dark, picked ? "foreground" : "btn") }}
							>
								<T v="meta" w="semibold" style={{ color: token(dark, picked ? "background" : "foreground") }}>
									{e.label}
								</T>
							</Pressable>
						);
					})}
				</View>
				{begun ? null : (
					<StepRow
						testID="repeat.start"
						name={t("Starts")}
						value={wdmOf(first)}
						onLess={near(first, -1) >= today ? tap({ start: near(first, -1) }) : undefined}
						onMore={tap({ start: near(first, 1) })}
					/>
				)}
				<StepRow
					testID="repeat.until"
					name={t("Ends")}
					value={wdmOf(last)}
					onLess={plusDays(last, -7) >= base ? tap({ until: plusDays(last, -7), count: undefined }) : undefined}
					onMore={tap({ until: plusDays(last, 7), count: undefined })}
				/>
				<StepRow
					testID="repeat.count"
					name={t("Sessions")}
					value={String(n)}
					onLess={tap({ count: n - 1, until: undefined })}
					onMore={tap({ count: n + 1, until: undefined })}
				/>
				{at === null ? null : (
					<StepRow
						testID="repeat.time"
						name={t("Time")}
						value={t("{from} to {to}", { from: clock(at), to: clock(at + len) })}
						onLess={at >= STEP ? () => put({}, { time: at - STEP }) : undefined}
						onMore={at + STEP < DAY1 ? () => put({}, { time: at + STEP }) : undefined}
					/>
				)}
				<StepRow
					testID="repeat.length"
					name={t("Length")}
					value={minsText(len)}
					onLess={len > STEP ? () => put({}, { len: len - STEP }) : undefined}
					onMore={len < MAX_LEN ? () => put({}, { len: len + STEP }) : undefined}
				/>
				{/* At the cap the "+" taps grey out: this line says why. */}
				{n >= MAX_SERIES_ROWS ? (
					<T v="meta" testID="repeat.cap">
						{t("A series has at most {n} sessions", { n: MAX_SERIES_ROWS })}
					</T>
				) : null}
			</Glass>
		</Animated.View>
	);
}

/** "Daily", or "Weekly T2, T4 and T6". */
export function repeatText(days: string[]): string {
	const on = seriesWeekdays(days);
	if (on.length === 7) return t("Daily");
	const names = WEEK.filter(({ d }) => on.includes(d)).map(({ day }) => weekdayOf(day));
	const list = names.length > 1 ? t("{list} and {last}", { list: names.slice(0, -1).join(", "), last: names[names.length - 1] }) : (names[0] ?? "");
	return t("Weekly {days}", { days: list });
}

/** "14 sessions, T5 24/12 to T4 6/1". */
export const spanText = (days: string[]) =>
	days.length > 1
		? t("{n} sessions, {from} to {to}", { n: days.length, from: wdmOf(days[0]), to: wdmOf(days[days.length - 1]) })
		: `${t("{count} sessions", { count: days.length })}${days.length ? `, ${wdmOf(days[0])}` : ""}`;
