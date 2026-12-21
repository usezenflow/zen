import { SafeAreaView } from "react-native-safe-area-context";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Current } from "@/zen/components/current";
import { Mark } from "@/zen/components/animals";
import { RestCard } from "@/zen/components/restcard";
import { fadeIn, EASE } from "@/zen/components/tap";
import type { ParsedMarks } from "@/zen/lib/dlu/parse/student";
import { t } from "@/zen/lib/i18n";
import { getMarks } from "@/zen/lib/sync";
import { PartHead } from "@/zen/components/parthead";
import { useTheme, space, ff, fd } from "@/zen/lib/theme";

const num = (n: number | null | undefined, d = 2) => (n == null ? "" : n.toFixed(d).replace(".", ","));

/** currents-views.html marks: the GPA card, then each term as a grouped list. The Coil turns while the first fetch runs. */
export default function Marks() {
  const th = useTheme();
  const [m, setM] = useState<ParsedMarks | null>();
  const load = useCallback(() => void getMarks().then(setM), []);
  useEffect(() => { load(); }, [load]);
  const terms = [...(m?.terms ?? [])].reverse();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: th.bg }}>
      <ScrollView contentContainerStyle={{ padding: space.gutter, paddingTop: space.gutter, paddingBottom: 60 }}>
        <PartHead part="marks" title={t("marks")} onLand={load} />
        {m === undefined ? (
          <Animated.View entering={fadeIn} style={s.loading}>
            <Mark kind="coil" size={96} />
            <Text style={[s.tt, { color: th.ink }]}>{t("marksLoadT")}</Text>
            <Text style={[s.ts, { color: th.muted }]}>{t("marksLoadSub")}</Text>
          </Animated.View>
        ) : !m?.marks.length ? (
          <Animated.View entering={fadeIn}><RestCard lab={t("cumulative")} title={t("noMarksT")} sub={t("noMarks")} h={150} /></Animated.View>
        ) : (
          <>
            <Animated.View entering={fadeIn} style={[s.art, { backgroundColor: th.well, borderColor: th.dark ? th.artLine : th.line }]}>
              <Current kind="plan" seed={9} mode="stat" />
              <View style={s.in}>
                <Text style={[s.mt, { color: th.muted }]}>{t("cumulative")}</Text>
                <View style={s.foot}>
                  <Text style={[s.big, { color: th.ink }]}>{num(m.gpa4)}</Text>
                  <Text style={[s.mt, { color: th.muted, marginTop: 6 }]}>{t("creditsGpa", { n: m.creditsEarned ?? 0 })}</Text>
                </View>
              </View>
            </Animated.View>
            {terms.map((tm, ti) => (
              <Animated.View key={`${tm.yearStudy}|${tm.termId}`} entering={FadeInDown.delay(60 + Math.min(ti, 8) * 30).duration(220).easing(EASE)}>
                <Text style={[s.grpH, { color: th.muted }]}>
                  {[t("termOf", { t: tm.termId.replace(/^HK0?/, ""), y: tm.yearStudy }), num(tm.gpa4)].filter(Boolean).join(" · ")}
                </Text>
                <View style={[s.grp, { backgroundColor: th.raise }]}>
                  {m.marks.filter((k) => k.credits > 0 && k.yearStudy === tm.yearStudy && k.termId === tm.termId).map((k, i) => (
                    <View key={k.scheduleStudyUnitId} style={s.r}>
                      {i > 0 && <View style={[s.sep, { backgroundColor: th.line }]} />}
                      <View style={s.lbl}>
                        <Text style={[s.name, { color: th.ink }]} numberOfLines={1}>{k.curriculumName}</Text>
                        <Text style={[s.small, { color: th.muted }]}>{t("credits", { n: k.credits })}</Text>
                      </View>
                      <Text style={[s.sc, { color: th.ink }]}>{num(k.score10, 1)}</Text>
                      <View style={[s.lt, { backgroundColor: th.chip }]}><Text style={[s.ltT, { color: th.ink }]}>{k.letter ?? ""}</Text></View>
                    </View>
                  ))}
                  <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.line, { borderColor: th.line }]} />
                </View>
              </Animated.View>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  loading: { marginTop: 150, alignItems: "center", gap: 14 },
  tt: { fontSize: 17, lineHeight: 24, fontFamily: ff("400"), textAlign: "center" },
  ts: { maxWidth: 220, fontSize: 15, lineHeight: 22, fontFamily: ff("400"), textAlign: "center" },
  art: { marginTop: 18, height: 170, borderRadius: 34, overflow: "hidden", borderWidth: 1 },
  in: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, paddingTop: 22, paddingHorizontal: 22, paddingBottom: 20 },
  mt: { fontSize: 15, lineHeight: 22, fontFamily: ff("400") },
  foot: { flex: 1, justifyContent: "flex-end" },
  big: { fontSize: 64, lineHeight: 64, fontFamily: fd("200"), fontVariant: ["tabular-nums"] },
  grpH: { marginTop: 22, marginHorizontal: 4, marginBottom: 8, fontSize: 14, fontFamily: ff("400") },
  grp: { borderRadius: 22, overflow: "hidden" },
  line: { borderRadius: 22, borderWidth: 1 },
  r: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 16 },
  sep: { position: "absolute", top: 0, left: 16, right: 0, height: 1 },
  lbl: { flex: 1, minWidth: 0 },
  name: { fontSize: 17, lineHeight: 24, fontFamily: ff("400") },
  small: { marginTop: 1, fontSize: 14, lineHeight: 20, fontFamily: ff("400") },
  sc: { width: 44, textAlign: "right", fontSize: 22, fontFamily: fd("200"), fontVariant: ["tabular-nums"] },
  lt: { width: 36, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  ltT: { fontSize: 14, fontFamily: ff("600") },
});
