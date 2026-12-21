import { zonedNow } from "@/core";
import type { NluUsage } from "@/shared";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { getUsage } from "@/api/nlu";
import { T } from "@/components/home/t";
import { Banner } from "@/components/ui/banner";
import { DayHead, ListRow, Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { TypeBadge } from "@/components/ui/type-badge";
import { format, t, weekdayShort } from "@/lib/i18n";
import { token } from "@/lib/palette/theme";
import { usePreferences } from "@/lib/preferences";
import { useColorScheme } from "@/lib/useColorScheme";

const ROWS = [
	{ key: "day", label: "Today", icon: "later" },
	{ key: "week", label: "This week", icon: "week" },
] as const;

/** From here the meter turns to the exam ink and says when the window resets. */
const LOW = 80;

/** The week window resets on Monday; the day window at midnight. */
function resetLabel(key: "day" | "week", full: boolean, now: Date): string {
	if (key === "day") return t(full ? "Used up, resets at 00:00" : "Resets at 00:00");
	const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (8 - (now.getDay() || 7)));
	const day = `${weekdayShort(monday)} ${format(monday, "dd/MM")}`;
	return t(full ? "Used up, resets {day}" : "Resets {day}", { day });
}

type State = NluUsage | "loading" | "error";

/** Settings "AI usage": how much of the day and week windows is spent (mockups `usageGroup`). */
export function UsageSection() {
	const dark = useColorScheme().isDarkColorScheme;
	const tz = usePreferences().prefs.timezone;
	const [state, setState] = useState<State>("loading");

	const load = useCallback(() => {
		setState("loading");
		getUsage().then(setState, () => setState("error"));
	}, []);
	useEffect(load, [load]);

	if (state === "error") {
		return (
			<>
				<DayHead name={t("AI usage")} />
				<Banner icon="warn" kind="exam" title={t("Usage didn't load")} body={t("The server didn't answer")} action={t("Try again")} onAction={load} />
			</>
		);
	}

	return (
		<>
			<DayHead name={t("AI usage")} />
			<Panel>
				{ROWS.map(({ key, label, icon }) => {
					const lead = <TypeBadge kind="study" size="mid" icon={icon} />;
					if (state === "loading") {
						return (
							<ListRow
								key={key}
								lead={lead}
								title={t(label)}
								sub={<Skeleton style={{ height: 6, marginTop: 8 }} />}
								right={<Skeleton style={{ width: 60, height: 22 }} />}
							/>
						);
					}
					const pct = Math.max(0, Math.min(100, state[key]));
					const low = pct >= LOW;
					const ink = low ? token(dark, "kindExamInk") : undefined;
					return (
						<ListRow
							key={key}
							lead={lead}
							title={t(label)}
							sub={
								<>
									<View
										accessibilityRole="progressbar"
										accessibilityLabel={`${t("AI usage")} ${t(label).toLowerCase()}`}
										accessibilityValue={{ min: 0, max: 100, now: pct }}
										style={{ height: 6, borderRadius: 3, marginTop: 8, overflow: "hidden", backgroundColor: token(dark, "line") }}
									>
										<View style={{ height: 6, borderRadius: 3, width: `${pct}%`, backgroundColor: ink ?? token(dark, "bar") }} />
									</View>
									{low ? (
										<T v="meta" style={{ marginTop: 6, color: ink }}>
											{resetLabel(key, pct >= 100, zonedNow(tz))}
										</T>
									) : null}
								</>
							}
							right={
								<T v="t3" w="bold" accessible={false} style={[{ width: 60, textAlign: "right", fontVariant: ["tabular-nums"] }, ink ? { color: ink } : null]}>
									{pct}%
								</T>
							}
						/>
					);
				})}
			</Panel>
		</>
	);
}
