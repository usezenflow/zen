import { Pressable, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { T } from "@/components/home/t";
import { UiIcon } from "@/components/Icons";
import { Glass } from "@/components/ui/glass";
import { TypeBadge } from "@/components/ui/type-badge";
import { t } from "@/lib/i18n";
import { tint, token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

const RING = 28;
const STROKE = 3.5;
const R = (RING - STROKE) / 2;
const ROUND = 2 * Math.PI * R;

/** Prep sittings done, as a ring that fills; a check once all are done. The card's label says the count aloud. */
function PrepRing({ done, total }: { done: number; total: number }) {
	const dark = useColorScheme().isDarkColorScheme;
	const all = done >= total;
	const circle = { cx: RING / 2, cy: RING / 2, r: R, strokeWidth: STROKE, fill: "none" };
	return (
		<View testID="prep-ring" style={{ width: RING, height: RING, alignItems: "center", justifyContent: "center" }}>
			<Svg width={RING} height={RING} style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
				<Circle {...circle} stroke={tint(token(dark, "foreground"), 0.16)} />
				{done > 0 ? <Circle {...circle} stroke={token(dark, "bar")} strokeLinecap="round" strokeDasharray={`${(ROUND * Math.min(done, total)) / total} ${ROUND}`} /> : null}
			</Svg>
			{all ? <UiIcon name="check" size={14} color={token(dark, "foreground")} strokeWidth={2.6} /> : null}
		</View>
	);
}

/** An exam: its title, then days left and when it is on one quiet line, and a ring for the prep done. */
export function ExamLine({
	title,
	when,
	daysLeft,
	done,
	total,
	onPress,
	testID,
}: {
	title: string;
	/** Weekday, date and time. */
	when: string;
	/** Left out for an exam already taken. */
	daysLeft?: number;
	done: number;
	total: number;
	onPress?: () => void;
	testID?: string;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const left = daysLeft === undefined ? null : daysLeft > 1 ? t("{n} days left", { n: daysLeft }) : daysLeft === 1 ? t("Tomorrow") : t("Today");
	const prep = total ? t("{done}/{total} prep sessions done", { done, total }) : null;
	return (
		<Pressable
			testID={testID}
			accessibilityRole="button"
			accessibilityLabel={[title, left, when, prep].filter(Boolean).join(", ")}
			onPress={onPress}
			className="active:opacity-70"
		>
			<Glass radius={28} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingLeft: 16, paddingRight: 20 }}>
				<TypeBadge kind="exam" size="mid" />
				<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
					{/* An exam already taken steps back. */}
					<T v="t3" className={left ? undefined : "text-muted-foreground"}>
						{title}
					</T>
					<View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 10 }}>
						{left ? (
							<T v="meta" w="semibold" style={{ color: token(dark, daysLeft !== undefined && daysLeft <= 1 ? "kindExamInk" : "foreground") }}>
								{left}
							</T>
						) : null}
						<T v="meta" style={{ fontVariant: ["tabular-nums"] }}>
							{when}
						</T>
					</View>
					{total > 0 && done === 0 ? <T v="meta">{t("{n} prep sessions", { n: total })}</T> : null}
				</View>
				{done > 0 ? <PrepRing done={done} total={total} /> : null}
			</Glass>
		</Pressable>
	);
}
