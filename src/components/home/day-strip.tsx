import type { Session } from "@/shared";
import { addDays } from "date-fns";
import { memo, startTransition, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { T } from "@/components/home/t";
import { WeekPager } from "@/components/home/week-pager";
import { UiIcon } from "@/components/Icons";
import { useLanguage } from "@/hooks/use-language";
import { kindOf } from "@/lib/home/kind";
import { formatTitle, t, weekdayShort } from "@/lib/i18n";
import { dateKey, getMonthGridDays } from "@/lib/month-date-math";
import { DURATION, timeTo, useReducedMotion } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";
import { mondayOf, sameWeekday } from "@/lib/week";

/** Dot size for no, one, two and three or more things. */
const DOT = [0, 4, 6, 8];

/** Undone classes, tasks, study sittings and due dates of a day. */
const loadOf = (list: Session[]) => list.filter((s) => !s.completedAt && ["lec", "dnd", "task", "study", "asg"].includes(kindOf(s))).length;

/** One day. Plain props and memo: a tap redraws the two days that change, not the 126 of three months. */
const DayCell = memo(function DayCell({
	ms,
	month,
	out,
	sel,
	isToday,
	exam,
	hol,
	load,
	onPick,
}: {
	ms: number;
	month: boolean;
	/** A day of the month before or after: quiet, with no fill. */
	out: boolean;
	sel: boolean;
	isToday: boolean;
	exam: boolean;
	hol: boolean;
	load: number;
	onPick: (d: Date) => void;
}) {
	useLanguage();
	const dark = useColorScheme().isDarkColorScheme;
	const ink = token(dark, "foreground");
	const quiet = token(dark, "mutedForeground");
	const d = new Date(ms);
	const key = dateKey(d);
	const dot = DOT[Math.min(3, load)];
	const fill = out ? undefined : sel ? ink : exam ? token(dark, "kindExam") : hol ? token(dark, "kindHol") : undefined;
	const num = out ? quiet : sel ? token(dark, "background") : exam ? token(dark, "kindExamInk") : hol ? token(dark, "kindHolInk") : ink;
	return (
		<Pressable
			testID={`day.${key}`}
			accessibilityRole="button"
			accessibilityLabel={[formatTitle(d, "EEEE, d MMMM"), isToday && t("Today"), exam && t("Exam"), hol && t("All day"), load > 0 && t("{count} items", { count: load })].filter(Boolean).join(", ")}
			accessibilityState={{ selected: sel }}
			onPress={() => onPick(new Date(ms))}
			style={{
				width: `${100 / 7}%`,
				// Fixed: the largest load dot made its week a point taller and shook the rows below.
				height: month ? 62 : 66,
				alignItems: "center",
				gap: 2,
				paddingTop: 4,
			}}
		>
			<View
				style={{
					width: 44,
					height: 44,
					borderRadius: 22,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: fill,
					borderWidth: isToday && !sel ? 1.5 : 0,
					borderColor: ink,
				}}
			>
				{/* Capped: the numeral sits in a 44pt disc. */}
				<T v="t3" w={out ? "medium" : "semibold"} maxFontSizeMultiplier={1.4} style={{ color: num }}>
					{String(d.getDate())}
				</T>
			</View>
			<View style={{ height: 12, flexDirection: "row", alignItems: "center", gap: 2 }}>
				{exam ? <UiIcon name="cap" size={12} strokeWidth={2} color={out ? quiet : token(dark, "kindExamInk")} /> : null}
				{hol ? <UiIcon name="sun" size={12} strokeWidth={2} color={out ? quiet : token(dark, "kindHolInk")} /> : null}
				{dot ? <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: quiet }} /> : null}
			</View>
		</Pressable>
	);
});

/** The weeks or the months, laid over each other; the one not in view is see-through and deaf. */
function Pages({ month, on, selected, today, byDay, onPick }: { month: boolean; on: boolean; selected: Date; today: Date; byDay: Map<string, Session[]>; onPick: (d: Date) => void }) {
	const reduce = useReducedMotion();
	// Only the one coming in fades: two sets of numbers over each other were unreadable.
	const fade = useAnimatedStyle(() => ({ opacity: on ? timeTo(1, reduce, DURATION.fast) : 0 }));
	return (
		<Animated.View
			pointerEvents={on ? "auto" : "none"}
			accessibilityElementsHidden={!on}
			importantForAccessibility={on ? "auto" : "no-hide-descendants"}
			style={[{ position: "absolute", top: 0, left: 0, right: 0 }, fade]}
		>
			<WeekPager
				unit={month ? "month" : "week"}
				at={selected}
				onPage={(p) => onPick(month ? p : sameWeekday(selected, p))}
				renderPage={(p) => (
					<View style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 10 }}>
						{(month ? getMonthGridDays(p) : Array.from({ length: 7 }, (_, i) => addDays(p, i))).map((d) => {
							const key = dateKey(d);
							const list = byDay.get(key) ?? [];
							return (
								<DayCell
									key={key}
									ms={d.getTime()}
									month={month}
									out={month && d.getMonth() !== p.getMonth()}
									sel={dateKey(selected) === key}
									isToday={dateKey(today) === key}
									exam={list.some((s) => kindOf(s) === "exam")}
									hol={list.some((s) => kindOf(s) === "hol")}
									load={loadOf(list)}
									onPick={onPick}
								/>
							);
						})}
					</View>
				)}
			/>
		</Animated.View>
	);
}

/** One week or the whole month (mockups/ui.js `week`, `month`): a numeral disc per day, and under it a load dot and a glyph for an exam or a day off. */
export const DayStrip = memo(function DayStrip({
	view,
	selected,
	today,
	byDay,
	onPick,
}: {
	view: "week" | "month";
	selected: Date;
	today: Date;
	byDay: Map<string, Session[]>;
	onPick: (d: Date) => void;
}) {
	useLanguage();
	const month = view === "month";
	// The month's 42 days are drawn once Home is idle, so switching to them only shows them.
	const [warm, setWarm] = useState(false);
	useEffect(() => {
		const id = setTimeout(() => startTransition(() => setWarm(true)), 600);
		return () => clearTimeout(id);
	}, []);
	const pages = { selected, today, byDay, onPick };
	return (
		<View className="mt-3">
			<View className="-mx-1.5 flex-row">
				{Array.from({ length: 7 }, (_, i) => weekdayShort(addDays(mondayOf(selected), i))).map((w) => (
					<View key={w} className="flex-1 items-center">
						<T v="meta" numberOfLines={1} maxFontSizeMultiplier={1.4}>
							{w}
						</T>
					</View>
				))}
			</View>
			{/* The height changes at once: rows sliding through the grid covered its numbers. */}
			<View style={{ marginHorizontal: -16, overflow: "hidden", height: month ? (getMonthGridDays(selected).length / 7) * 62 : 66 }}>
				<Pages month={false} on={!month} {...pages} />
				{warm || month ? <Pages month on={month} {...pages} /> : null}
			</View>
		</View>
	);
});
