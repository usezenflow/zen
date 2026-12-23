import { useCallback, useState } from "react";
import { View } from "react-native";
import { Figure, PartScreen, termName } from "@/components/campus/part-screen";
import { T } from "@/components/home/t";
import { UiIcon } from "@/components/Icons";
import { Glass } from "@/components/ui/glass";
import { DayHead, ListRow, Panel } from "@/components/ui/panel";
import { locale, t } from "@/lib/i18n";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";
import type { ParsedMarks } from "@/zen/lib/dlu/parse/student";
import { KIND_TOKENS, type Kind } from "@/components/ui/type-badge";
import { getMarks } from "@/zen/lib/sync";

const num = (n: number, digits: number) => n.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** The grade's colour, good to failed. The letter says the same, so colour is never the only sign. */
const GRADE: Record<string, Kind> = { A: "study", B: "lec", C: "task", D: "exam" };

/** Marks from the portal: the GPA so far, then each term's courses, newest first. */
export default function MarksScreen() {
	const dark = useColorScheme().isDarkColorScheme;
	const [marks, setMarks] = useState<ParsedMarks | null>();
	const load = useCallback(() => void getMarks().then(setMarks), []);
	const terms = [...(marks?.terms ?? [])]
		.reverse()
		.map((term) => ({ term, rows: (marks?.marks ?? []).filter((m) => m.credits > 0 && m.yearStudy === term.yearStudy && m.termId === term.termId).sort((a, b) => Number(a.score10 === null) - Number(b.score10 === null)) }))
		.filter(({ rows }) => rows.length);

	return (
		<PartScreen
			part="marks"
			title={t("Marks")}
			loaded={marks !== undefined}
			load={load}
			empty={marks?.marks.length ? null : { title: t("No marks yet"), synced: t("Marks show up here once synced"), connect: t("Connect Online to see your marks") }}
		>
			{typeof marks?.gpa4 === "number" ? (
				<Glass radius={28} style={{ paddingVertical: 18, paddingHorizontal: 20 }}>
					<Figure label={t("GPA so far")} value={num(marks.gpa4, 2)} sub={marks.creditsEarned ? t("{n} credits", { n: marks.creditsEarned }) : undefined} />
				</Glass>
			) : null}
			{terms.map(({ term, rows }) => (
				<View key={`${term.yearStudy}|${term.termId}`}>
					<DayHead name={termName(term.termId)} date={term.yearStudy} right={term.gpa4 === null ? undefined : `GPA ${num(term.gpa4, 2)}`} />
					<Panel>
						{rows.map((m) => {
							const waiting = m.score10 === null;
							const failed = !waiting && (m.passed === false || /^F/i.test(m.letter ?? ""));
							const grade = failed
								? ({ fill: "destructive", ink: "destructiveForeground" } as const)
								: KIND_TOKENS[GRADE[m.letter?.[0].toUpperCase() ?? ""] ?? (waiting || m.letter ? "dnd" : "study")];
							return (
							<ListRow
								key={m.scheduleStudyUnitId}
								lead={
									<View
										accessible
										accessibilityLabel={waiting ? t("No marks yet") : (m.letter ?? undefined)}
										className="size-11 items-center justify-center rounded-full"
										style={{ backgroundColor: token(dark, grade.fill) }}
									>
										{/* Capped: the letter sits in a 44pt disc. */}
										{m.letter ? <T w="semibold" maxFontSizeMultiplier={1.4} style={{ color: token(dark, grade.ink) }}>{m.letter}</T> : <UiIcon name={waiting ? "later" : failed ? "x" : "check"} size={20} color={token(dark, grade.ink)} />}
									</View>
								}
								title={m.curriculumName}
								quiet={waiting}
								sub={m.extra ? t("Not counted towards your degree") : t("{n} credits", { n: m.credits })}
								right={
									m.score10 === null ? undefined : <T v="t3" w="semibold" style={{ fontVariant: ["tabular-nums"] }}>
										{num(m.score10, 1)}
									</T>
								}
							/>
							);
						})}
					</Panel>
				</View>
			))}
		</PartScreen>
	);
}
