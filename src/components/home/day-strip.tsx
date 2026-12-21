import type { Session } from "@/shared";
import { addDays } from "date-fns";
import { Pressable, View } from "react-native";
import { T } from "@/components/home/t";
import { WeekPager } from "@/components/home/week-pager";
import { kindOf } from "@/lib/home/kind";
import { dateKey, getMonthGridDays } from "@/lib/month-date-math";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";
import { sameWeekday } from "@/lib/week";

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const DOT = [0, 4, 6, 8];

/** Undone classes, tasks, study sittings and due dates of a day, at most 3: the size of its dot. */
export function dayLoadLevel(list: Session[]): 0 | 1 | 2 | 3 {
	const n = list.filter((s) => !s.completedAt && ["lec", "dnd", "task", "study", "asg"].includes(kindOf(s))).length;
	return Math.min(3, n) as 0 | 1 | 2 | 3;
}

/** One week or the whole month (mockups/ui.js `week`, `month`): a numeral disc and a load dot per day. */
export function DayStrip({
	view,
	selected,
	today,
	byDay,
	onPick,
	first,
	last,
}: {
	view: "week" | "month";
	selected: Date;
	today: Date;
	byDay: Map<string, Session[]>;
	onPick: (d: Date) => void;
	/** Week view: the first and last week that can be shown. */
	first?: Date;
	last?: Date;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const ink = token(dark, "foreground");
	const month = view === "month";
	const cell = (d: Date, page?: Date) => {
		const key = dateKey(d);
		const list = byDay.get(key) ?? [];
		const sel = dateKey(selected) === key;
		const exam = list.some((s) => kindOf(s) === "exam");
		const hol = list.some((s) => kindOf(s) === "hol");
		const isToday = dateKey(today) === key;
		const dot = DOT[dayLoadLevel(list)];
		const fill = sel ? ink : exam ? token(dark, "kindExam") : hol ? token(dark, "kindHol") : undefined;
		const num = sel ? token(dark, "background") : exam ? token(dark, "kindExamInk") : hol ? token(dark, "kindHolInk") : ink;
		return (
			<Pressable
				key={key}
				testID={`day.${key}`}
				accessibilityRole="button"
				accessibilityLabel={key}
				accessibilityState={{ selected: sel }}
				onPress={() => onPick(d)}
				style={{
					width: `${100 / 7}%`,
					minHeight: month ? 62 : 66,
					alignItems: "center",
					gap: 5,
					paddingTop: 4,
					paddingBottom: 6,
					opacity: !page || d.getMonth() === page.getMonth() ? 1 : 0.35,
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
					<T size={19} lh={23.75} w="semibold" style={{ color: num }}>
						{String(d.getDate())}
					</T>
				</View>
				{dot ? <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: ink, opacity: 0.45 }} /> : null}
			</Pressable>
		);
	};
	return (
		<View className="mt-3">
			<View className="-mx-1.5 flex-row">
				{WEEKDAYS.map((w) => (
					<View key={w} className="flex-1 items-center">
						<T v="meta">{w}</T>
					</View>
				))}
			</View>
			<View style={{ marginHorizontal: -16, height: month ? (getMonthGridDays(selected).length / 7) * 62 : undefined, overflow: "hidden" }}>
				<WeekPager
					unit={view}
					at={selected}
					first={first}
					last={last}
					onPage={(p) => onPick(month ? p : sameWeekday(selected, p))}
					renderPage={(p) => (
						<View style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 10 }}>
							{(month ? getMonthGridDays(p) : Array.from({ length: 7 }, (_, i) => addDays(p, i))).map((d) => cell(d, month ? p : undefined))}
						</View>
					)}
				/>
			</View>
		</View>
	);
}
