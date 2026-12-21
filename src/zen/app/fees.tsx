import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Current } from "@/zen/components/current";
import { RestCard } from "@/zen/components/restcard";
import { PartHead } from "@/zen/components/parthead";
import { fadeIn, Tap, EASE } from "@/zen/components/tap";
import { loadCreds, owed, payUrl, type PortalFeeRow } from "@/zen/lib/dlu";
import { nextFeeMonth } from "@/zen/lib/dlu/season";
import { t } from "@/zen/lib/i18n";
import { ask, getFeeRows, vnd } from "@/zen/lib/sync";
import { useTheme, space, ff, fd } from "@/zen/lib/theme";

const left = (r: PortalFeeRow) => Math.max(0, r.ConNo ?? 0, r.PaidLeft ?? 0);
// "Mẫu thiết kế [3.0 tc] " → the name, and 3 credits for the small line
const split = (name = "") => { const m = /\s*\[(\d+(?:[.,]\d+)?)\s*tc\]\s*$/i.exec(name.trim()); return { name: m ? name.trim().slice(0, m.index) : name.trim(), tc: m ? Number(m[1].replace(",", ".")) : 0 }; };

/** currents-views.html fees: what is owed on the card, a full-width pay pill, then every fee line term by term, newest first. Pay opens e-bills and asks again on return. */
export default function Fees() {
  const { top } = useSafeAreaInsets(); // a full screen: the safe area stands in for the mockup's 54px; in the settings sheet it is 0
  const th = useTheme();
  const [rows, setRows] = useState<PortalFeeRow[] | null>();
  const [nextMonth] = useState(() => nextFeeMonth(Date.now())); // read once: render stays pure
  const [id, setId] = useState("");
  const load = useCallback(() => { void getFeeRows().then((r) => setRows(r && r.filter((x) => (x.DebtAmount ?? 0) > 0))); void loadCreds().then((c) => setId(c?.studentId ?? "")); }, []);
  useEffect(() => { load(); }, [load]);
  const paying = useRef(false); // back from the pay page: ask again once
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => { if (st === "active" && paying.current) { paying.current = false; void ask("fees"); } });
    return () => sub.remove();
  }, []);

  const terms = [...new Set((rows ?? []).map((r) => `${r.YearStudy}|${r.TermID}`))].sort().reverse();
  const due = (rows ?? []).filter((r) => left(r) > 0);
  const total = owed(rows ?? []);
  const term = (k: string) => { const [y, tm] = k.split("|"); return t("termOf", { t: tm.replace(/^HK0?/, ""), y }); }; // the portal says "HK01"
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: th.bg }}>
      <ScrollView contentContainerStyle={{ padding: space.gutter, paddingTop: top ? 0 : space.gutter, paddingBottom: 60 }}>
        <PartHead part="fees" title={t("fees")} onLand={load} />
        {rows === undefined ? null : !rows ? (
          <Animated.View entering={fadeIn}><RestCard lab={t("fees")} title={t("noFeesT")} sub={t("noFees")} h={150} /></Animated.View>
        ) : total > 0 ? (
          <>
            <Animated.View entering={fadeIn} style={[s.art, { backgroundColor: th.well, borderColor: th.dark ? th.artLine : th.line }]}>
              <Current kind="exam" seed={3} mode="stat" />
              <View style={s.in}>
                <Text style={[s.mt, { color: th.muted }]}>{t("owedT")}</Text>
                <View style={s.foot}>
                  <Text style={[s.big, { color: th.ink }]} numberOfLines={1} adjustsFontSizeToFit>{vnd(total)}</Text>
                  <Text style={[s.mt, { color: th.muted, marginTop: 6 }]} numberOfLines={2}>{t("owedLines", { n: due.length, term: term(`${due[0].YearStudy}|${due[0].TermID}`) })}</Text>
                </View>
              </View>
            </Animated.View>
            <Tap onPress={() => { paying.current = true; Linking.openURL(payUrl(id)).catch(() => {}); }} accessibilityRole="link" style={[s.pay, { backgroundColor: th.ink }]}>
              <Text style={[s.payT, { color: th.onAccent }]}>{t("pay")}</Text>
            </Tap>
          </>
        ) : (
          <Animated.View entering={fadeIn}><RestCard lab={t("fees")} title={t("paidAll")} sub={t("paidSub", { m: nextMonth })} leaf="color" h={150} /></Animated.View>
        )}
        {terms.map((k, ti) => {
          const mine = (rows ?? []).filter((r) => `${r.YearStudy}|${r.TermID}` === k);
          return (
            <Animated.View key={k} entering={FadeInDown.delay(60 + Math.min(ti, 8) * 30).duration(220).easing(EASE)}>
              <Text style={[s.grpH, { color: th.muted }]}>
                {[term(k), vnd(mine.reduce((a, r) => a + (r.DebtAmount ?? 0), 0))].join(" · ")}
              </Text>
              <View style={[s.grp, { backgroundColor: th.raise }]}>
                {mine.map((r, i) => {
                  const { name, tc } = split(r.FeeName ?? "");
                  const rest = left(r);
                  const note = [tc ? t("creditsShort", { n: tc }) : "", rest ? t("feesLeft", { amount: vnd(rest) }) : r.PaidDate ? t("paidOn", { d: /^\d{4}-/.test(r.PaidDate) ? `${r.PaidDate.slice(8, 10)}/${r.PaidDate.slice(5, 7)}` : r.PaidDate.slice(0, 5) }) : ""].filter(Boolean).join(" · ");
                  return (
                    <View key={`${k}|${i}`} style={s.r}>
                      {i > 0 && <View style={[s.sep, { backgroundColor: th.line }]} />}
                      <View style={s.lbl}>
                        <Text style={[s.name, { color: th.ink }]} numberOfLines={1}>{name}</Text>
                        {!!note && <Text style={[s.small, { color: rest ? th.err : th.muted }]}>{note}</Text>}
                      </View>
                      <Text style={[s.amt, { color: th.ink }]}>{vnd(r.DebtAmount ?? 0)}</Text>
                    </View>
                  );
                })}
                <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.line, { borderColor: th.line }]} />
              </View>
            </Animated.View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  art: { marginTop: 18, height: 170, borderRadius: 34, overflow: "hidden", borderWidth: 1 },
  in: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, paddingTop: 22, paddingHorizontal: 22, paddingBottom: 20 },
  mt: { fontSize: 15, lineHeight: 22, fontFamily: ff("400") },
  foot: { flex: 1, justifyContent: "flex-end" },
  big: { fontSize: 34, lineHeight: 40, fontFamily: fd("200"), fontVariant: ["tabular-nums"] },
  pay: { marginTop: 12, height: 52, borderRadius: 99, alignItems: "center", justifyContent: "center" },
  payT: { fontSize: 16, fontFamily: ff("500") },
  grpH: { marginTop: 22, marginHorizontal: 4, marginBottom: 8, fontSize: 14, fontFamily: ff("400") },
  grp: { borderRadius: 22, overflow: "hidden" },
  line: { borderRadius: 22, borderWidth: 1 },
  r: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 16 },
  sep: { position: "absolute", top: 0, left: 16, right: 0, height: 1 },
  lbl: { flex: 1, minWidth: 0 },
  name: { fontSize: 17, lineHeight: 24, fontFamily: ff("400") },
  small: { marginTop: 1, fontSize: 14, lineHeight: 20, fontFamily: ff("400") },
  amt: { fontSize: 16, fontFamily: ff("500"), fontVariant: ["tabular-nums"] },
});
