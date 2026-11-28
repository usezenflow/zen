import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Reanimated, { SlideInDown, SlideOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/icons";
import { useTheme, ff, fd } from "@/lib/theme";
import { t } from "@/lib/i18n";

export type AskOpt = { label: string; detail?: string; on?: boolean; run: () => void };
export type AskQ = { ask?: string; sub?: string; row?: boolean; options: AskOpt[] };

// mockup .sheet footer: a number answers too. Not in i18n yet: move it there with the i18n owner.
const NUMBER_HINT = "Nói “cái 1” cũng được";

/**
 * "Which one": a sheet on the bottom edge over the veil, so the thumb reaches it and the page stays in view.
 * One question answers at a tap. Several step with back/next arrows; the answers run together on the last tap.
 */
export function AskSheet({ qs, onClose }: { qs: AskQ[]; onClose: () => void }) {
  const th = useTheme(), { bottom } = useSafeAreaInsets();
  const [i, setI] = useState(0), [picks, setPicks] = useState<number[]>([]);
  const q = qs[i], many = qs.length > 1, last = i === qs.length - 1;
  const pick = (k: number) => {
    const next = [...picks]; next[i] = k; setPicks(next);
    if (!last) return setI(i + 1);
    onClose();
    qs.forEach((x, j) => x.options[next[j] ?? 0]?.run());
  };
  const arrow = (d: -1 | 1, ok: boolean) => (
    <Pressable disabled={!ok} onPress={() => setI(i + d)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t(d < 0 ? "back" : "next")} style={[s.iconPill, { opacity: ok ? 1 : 0.4, backgroundColor: th.pillBg, borderColor: th.pillLine }]}>
      <Icon name={d < 0 ? "back" : "right"} size={24} color={th.ink} w={2} />
    </Pressable>
  );
  return (
    <Reanimated.View entering={SlideInDown.duration(240)} exiting={SlideOutDown.duration(160)} accessibilityViewIsModal style={[s.sheet, { backgroundColor: th.bg, paddingBottom: Math.max(38, bottom) }]}>
      <View style={[s.grab, { backgroundColor: th.line }]} />
      <View style={s.qRow}>
        {q.ask && <Text style={[s.q, { color: th.ink }]}>{q.ask}</Text>}
        {many && <Text style={[s.count, { color: th.muted }]}>{i + 1} / {qs.length}</Text>}
      </View>
      {q.sub && <Text style={[s.mt, { color: th.muted }]}>{q.sub}</Text>}
      <View style={q.row ? s.row : s.col}>
        {q.options.map((o, k) => {
          const on = picks[i] !== undefined ? picks[i] === k : !!o.on;
          if (q.row) return (
            <Pressable key={o.label + k} onPress={() => pick(k)} accessibilityRole="button" style={[s.pill, { backgroundColor: on ? th.ink : th.chip }]}>
              <View style={s.tx}>
                <Text style={[s.rowT, { color: on ? th.bg : th.ink, fontFamily: ff(on ? "600" : "500") }]}>{o.label}</Text>
                {o.detail && <Text style={[s.d, { color: on ? th.bg : th.ink }]}>{o.detail}</Text>}
              </View>
            </Pressable>
          );
          return (
            <Pressable key={o.label + k} onPress={() => pick(k)} accessibilityRole="button" style={[s.opt, k > 0 && { borderTopWidth: 1, borderTopColor: th.line }]}>
              <View style={[s.num, { borderColor: on ? th.ink : th.line, backgroundColor: on ? th.ink : undefined }]}>
                <Text style={[s.numT, { color: on ? th.onAccent : th.muted }]}>{k + 1}</Text>
              </View>
              <View style={s.tx}>
                <Text style={[s.tt, { color: th.ink }]}>{o.label}</Text>
                {o.detail && <Text style={[s.ts, { color: th.muted }]}>{o.detail}</Text>}
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={s.foot}>
        {many ? arrow(-1, i > 0) : <View style={s.ph} />}
        {!q.row && <Text style={[s.hint, { color: th.muted }]}>{NUMBER_HINT}</Text>}
        {many ? arrow(1, picks[i] !== undefined && !last) : <View style={s.ph} />}
      </View>
      <Pressable onPress={onClose} accessibilityRole="button"><Text style={[s.esc, { color: th.muted }]}>{t("askEsc")}</Text></Pressable>
    </Reanimated.View>
  );
}

const s = StyleSheet.create({
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 31, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingTop: 10, paddingHorizontal: 24, shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 15, shadowOffset: { width: 0, height: -10 }, elevation: 12 }, // mockup .sheet
  grab: { width: 38, height: 5, borderRadius: 3, alignSelf: "center", marginBottom: 14 },
  qRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12 },
  q: { flex: 1, minWidth: 0, fontSize: 26, lineHeight: 31, letterSpacing: -0.26, fontFamily: fd("300") }, // mockup .sheet .q
  count: { fontSize: 15, lineHeight: 20, fontFamily: ff("400"), fontVariant: ["tabular-nums"] },
  mt: { marginTop: 6, fontSize: 15, lineHeight: 20, fontFamily: ff("400") },
  col: { marginTop: 10 },
  row: { marginTop: 14, flexDirection: "row", gap: 8 },
  // mockup .opt: a numbered row, a 1px line between rows
  opt: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 8 },
  num: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  numT: { fontSize: 15, lineHeight: 20, fontFamily: ff("500") },
  tt: { fontSize: 17, lineHeight: 22, fontFamily: ff("500") },
  ts: { marginTop: 2, fontSize: 15, lineHeight: 20, fontFamily: ff("400") },
  foot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 14 },
  hint: { fontSize: 14, lineHeight: 20, fontFamily: ff("400") },
  ph: { width: 52 },
  iconPill: { width: 52, height: 52, borderRadius: 99, borderWidth: 1, alignItems: "center", justifyContent: "center" }, // mockup .pill.icon-only
  // numbered-in-a-row questions keep their pills
  pill: { height: 44, flexShrink: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, borderRadius: 99 },
  tx: { flex: 1, minWidth: 0, gap: 2 },
  rowT: { fontSize: 16, lineHeight: 21 },
  d: { fontSize: 14, lineHeight: 18, opacity: 0.65, fontFamily: ff("400"), fontVariant: ["tabular-nums"] },
  esc: { marginTop: 12, textAlign: "center", fontSize: 13, lineHeight: 18, fontFamily: ff("400") },
});
