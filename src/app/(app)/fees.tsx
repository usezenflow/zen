import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, View } from "react-native";
import { KoiMark } from "@/components/brand/koi";
import { Figure, PartScreen, termName } from "@/components/campus/part-screen";
import { T } from "@/components/home/t";
import { Button } from "@/components/ui/button";
import { Glass } from "@/components/ui/glass";
import { DayHead, ListRow, Panel } from "@/components/ui/panel";
import { StateBlock } from "@/components/ui/state-block";
import { Text } from "@/components/ui/text";
import { TypeBadge } from "@/components/ui/type-badge";
import { format, t } from "@/lib/i18n";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";
import { loadCreds, owed, type PortalFeeRow, payUrl } from "@/zen/lib/dlu";
import { nextFeeMonth } from "@/zen/lib/dlu/season";
import { ask, getFeeRows, vnd } from "@/zen/lib/sync";

/** "Mẫu thiết kế [3.0 tc]" without the credits. */
const feeName = (raw = "") => raw.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().replace(/\s*\*+$/, "").replace(/\s*\[\d+(?:[.,]\d+)?\s*tc\]$/i, "");

/** The portal sends "2026-03-01T…" or "01/03/2026". */
const paidDay = (d: string) => (/^\d{4}-/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : d.slice(0, 5));

const termKey = (r: PortalFeeRow) => `${r.YearStudy}|${r.TermID}`;

function FeeRow({ row }: { row: PortalFeeRow }) {
	const dark = useColorScheme().isDarkColorScheme;
	const rest = owed([row]);
	const paid = rest ? (rest < (row.DebtAmount ?? 0) ? t("{amount} left", { amount: vnd(rest) }) : t("Unpaid")) : row.PaidDate ? t("Paid {date}", { date: paidDay(row.PaidDate) }) : "";
	return (
		<ListRow
			lead={<TypeBadge kind={rest ? "danger" : "study"} size="mid" icon={rest ? "card" : "check"} />}
			title={feeName(row.FeeName)}
			sub={
				<View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 12 }}>
					{paid ? (
						<T v="meta" style={rest ? { color: token(dark, "destructive") } : undefined}>
							{paid}
						</T>
					) : null}
					<T v="meta" w="semibold" style={{ marginLeft: "auto", color: token(dark, "foreground"), fontVariant: ["tabular-nums"] }}>
						{vnd(row.DebtAmount ?? 0)}
					</T>
				</View>
			}
		/>
	);
}

/** Fees from the portal: what is left to pay, then every line term by term, newest first. Pay opens e-bills and asks again on return. */
export default function FeesScreen() {
	const [rows, setRows] = useState<PortalFeeRow[] | null>();
	const [studentId, setStudentId] = useState("");
	const [nextMonth] = useState(() => nextFeeMonth(Date.now()));
	const load = useCallback(() => {
		void getFeeRows().then((r) => setRows(r && r.filter((x) => (x.DebtAmount ?? 0) > 0)));
		void loadCreds().then((c) => setStudentId(c?.studentId ?? ""));
	}, []);
	const paying = useRef(false);
	useEffect(() => {
		const sub = AppState.addEventListener("change", (state) => {
			if (state !== "active" || !paying.current) return;
			paying.current = false;
			void ask("fees");
		});
		return () => sub.remove();
	}, []);
	const pay = () => {
		paying.current = true;
		Linking.openURL(payUrl(studentId)).catch(() => {
			paying.current = false;
		});
	};

	const all = rows ?? [];
	const total = owed(all);
	const terms = [...new Set(all.map(termKey))].sort().reverse();

	return (
		<PartScreen
			part="fees"
			title={t("Fees")}
			loaded={rows !== undefined}
			load={load}
			empty={rows ? null : { title: t("No fees yet"), synced: t("Fees show up here once synced"), connect: t("Connect Online to see your fees") }}
		>
			{total > 0 ? (
				<Glass radius={28} style={{ paddingVertical: 18, paddingHorizontal: 20 }}>
					<Figure label={t("Left to pay")} value={vnd(total)} sub={t("{n} unpaid fees", { n: all.filter((r) => owed([r]) > 0).length })} />
					<Button className="mt-4" onPress={pay}>
						<Text>{t("Pay fees")}</Text>
					</Button>
				</Glass>
			) : (
				<StateBlock
					testID="fees.paid"
					mark={<KoiMark size={64} />}
					title={t("All paid")}
					text={t("zen will remind you again in mid {month}", { month: format(new Date(2026, nextMonth - 1, 1), "MMMM") })}
				/>
			)}
			{terms.map((key) => {
				const mine = all.filter((r) => termKey(r) === key);
				return (
					<View key={key}>
						<DayHead name={termName(mine[0].TermID ?? "")} date={mine[0].YearStudy} right={mine.length > 1 ? vnd(mine.reduce((sum, r) => sum + (r.DebtAmount ?? 0), 0)) : undefined} />
						<Panel>
							{mine.map((r, i) => (
								<FeeRow key={`${key}|${i}`} row={r} />
							))}
						</Panel>
					</View>
				);
			})}
		</PartScreen>
	);
}
