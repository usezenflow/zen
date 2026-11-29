import { type ReactNode, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { Current } from "@/components/current";
import { Icon } from "@/components/art";
import type { IconName } from "@/components/icons";
import { Meter } from "@/components/meter";
import { Tap } from "@/components/tap";
import { fadeIn } from "@/components/tap";
import { t } from "@/lib/i18n";
import { useTheme, ff, fd } from "@/lib/theme";
import type { Rule } from "@/lib/types";
import type { Insights } from "@/planner";
import type { Model } from "@/planner/model";
import { candidates, clause } from "@/planner/mine";
import { Atlas } from "@/components/atlas";

/** The Mặt hồ head's count: how many rules Zen follows. Empty when none, the calm line below says the rest. */
export const rhythmHead = (i: Insights, rules: Rule[]) => { const n = rules.length + i.learned.length; return n ? t("learnedN", { n }) : ""; };

const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
/** "T6 18:00 - 22:00": the days and hours a said rule covers. */
const ruleSub = (r: Rule) => {
  const d = r.days.length ? [...r.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((x) => WD[x]).join(", ") : t("repeatEveryDay");
  const tm = r.to >= 1440 ? (r.from > 0 ? t("fromTime", { t: hm(r.from) }) : "") : `${hm(r.from)} - ${hm(r.to)}`;
  return tm ? `${d} ${tm}` : d;
};
const ORDER = [1, 2, 3, 4, 5, 6, 0]; // T2 first, CN last (getDay() is 0 = CN)
/** The part of the day that is yours, as who you are (Sáng, Trưa, Chiều, Tối). */
const WHO: { key: "whoAm" | "whoNoon" | "whoPm" | "whoNight"; icon: IconName }[] = [{ key: "whoAm", icon: "bird" }, { key: "whoNoon", icon: "sun" }, { key: "whoPm", icon: "target" }, { key: "whoNight", icon: "owl" }];
const WD = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"], PART = ["Sáng", "Trưa", "Chiều", "Tối"];

/** The owl (mockup currents-views.html): ink strokes, koi eyes. Stroke 6 on a 100 box, as the mockup. */
function Owl({ color, eye }: { color: string; eye: string }) {
  return (
    <Svg width={52} height={52} viewBox="0 0 100 100" fill="none" stroke={color} strokeWidth={6} strokeLinecap="round">
      <Circle cx={36} cy={46} r={13} />
      <Circle cx={64} cy={46} r={13} />
      <Path d="M44 66 L50 76 L56 66" />
      <Path d="M22 28 L36 34 M78 28 L64 34" />
      <Circle cx={36} cy={46} r={3} fill={eye} stroke="none" />
      <Circle cx={64} cy={46} r={3} fill={eye} stroke="none" />
    </Svg>
  );
}

/** The week at a glance, inside the Mặt hồ card: weekday by part of the day, brighter where you finish and move work, full where it is yours.
 * The card's title reads the same grid (`i.when`), so "Bạn là cú đêm" and the brightest row always agree. */
function Grid({ i, hue }: { i: Insights; hue: string }) {
  const th = useTheme();
  const w = i.when;
  return (
    <View style={s.mx}>
      <View style={s.mxRow}><View style={s.mxLab} />{ORDER.map((d) => <Text key={d} style={[s.mxDay, { color: th.muted }]}>{WD[d]}</Text>)}</View>
      {PART.map((lab, p) => (
        <View key={lab} style={s.mxRow}>
          <Text style={[s.mxLab, s.mxDay, { color: th.muted, textAlign: "left" }]}>{lab}</Text>
          {ORDER.map((d) => <View key={d} style={[s.cell, { backgroundColor: hue, opacity: w && p === w.part && w.wds.includes(d) ? 1 : 0.15 + 0.75 * (i.grid[d]?.[p] ?? 0) }]} />)}
        </View>
      ))}
    </View>
  );
}

/** "Nhất là T2, T4, T6": the days of your part, from the same grid as the title. */
const whoDays = (wds: number[]) => (wds.length >= 7 ? t("whoEvery") : t("whoDays", { days: ORDER.filter((d) => wds.includes(d)).map((d) => WD[d]).join(", ") }));

/** A grouped list (mockup .grp-h + .grp): one raised card, hairlines that start at the label's left edge. */
function Group({ label, rows }: { label: string; rows: ReactNode[] }) {
  const th = useTheme();
  return (
    <>
      <Text style={[s.grpH, { color: th.muted }]}>{label}</Text>
      <View style={[s.grp, { backgroundColor: th.raise, borderColor: th.line }]}>
        {rows.map((row, k) => (
          <View key={k}>
            {k > 0 && <View pointerEvents="none" style={[s.sep, { backgroundColor: th.line }]} />}
            {row}
          </View>
        ))}
      </View>
    </>
  );
}

/** magic.html 11-12: "Zen đã học được gì". The rules the planner applies now, what you said first, then what Zen learned, one row each; a swipe forgets one. */
export function Rhythm({ i, rules, m, hour, onForget, onForgetWhen }: { i: Insights; rules: Rule[]; m?: Model; hour?: number; onForget: (r: Rule) => void; onForgetWhen: (when: { hour: number } | { part: number }) => void }) {
  const th = useTheme();
  const rows = [
    ...i.learned.map((x) => ({ id: x.text, text: x.text, v: x.v, guess: x.guess, forget: x.part !== undefined ? () => onForgetWhen({ part: x.part! }) : x.hour !== undefined ? () => onForgetWhen({ hour: x.hour! }) : undefined })),
  ];
  const seen = i.grid.some((r) => r.some((v) => v > 0));
  // What the outcomes show now, up to five: the same rows as the rules below, each sure as far as its gate says.
  const found = useMemo(() => (m ? candidates(m).slice(0, 5) : []), [m]);
  const who = seen && i.when ? WHO[i.when.part] : undefined;
  const hue = th.hue.night; // the night kind: the card's current and bars
  return (
    <Animated.View entering={fadeIn}>
      {found.length > 0 && <Text style={[s.lab, s.labTop, { color: th.muted }]}>{t("insSection")}</Text>}
      {found.map((f, k) => (
        <View key={k} style={[s.find, { borderColor: th.line }]}>
          <Text style={[s.findT, { color: th.ink }]} numberOfLines={3}>{clause(f)}</Text>
          {f.sure !== undefined && <Meter v={f.sure} width={44} />}
        </View>
      ))}
      {/* mockup .art (height 236): the night current behind the owl and the week grid; before anything is seen the grid sits dim, a guess, not a claim */}
      <View style={[s.art, { backgroundColor: th.well, borderColor: th.dark ? th.artLine : th.line }]}>
        <Current mode="band" kind="night" seed={6} />
        <View style={s.in}>
          <View style={s.head}>
            {!seen ? <Icon name="help" size={52} color={th.ink} w={1.44} />
              : who && who.icon === "owl" ? <Owl color={th.ink} eye={th.brand} />
              : who ? <Icon name={who.icon} size={52} color={th.ink} w={1.44} /> : null}
            <View style={s.headTx}>
              <Text style={[s.artT, { color: th.ink }]}>{who ? t(who.key) : t("learnedLearning")}</Text>
              {who && i.when && <Text style={[s.artMeta, { color: th.muted }]}>{whoDays(i.when.wds)}</Text>}
            </View>
          </View>
          <View style={{ opacity: seen ? 1 : 0.35 }}>
            <Grid hue={hue} i={seen ? i : { ...i, grid: Array.from({ length: 7 }, () => [0.1, 0.1, 0.1, 0.1]), when: undefined }} />
          </View>
        </View>
      </View>
      {!rows.length && !rules.length && <Text style={[s.calm, { color: th.ink }]}>{t("learnedCold")}</Text>}
      {rows.length > 0 && <Group label={t("learnedTitle")} rows={rows.map((x) => (
        <View key={x.id} style={s.rw}>
          <Text style={[s.lbl, { color: th.ink }]} numberOfLines={2}>{x.text}</Text>
          {x.v !== undefined && <Meter v={x.v} guess={x.guess} width={44} />}
          {x.forget && <Tap onPress={x.forget} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${t("forget")}: ${x.text}`}><Text style={[s.v, { color: th.muted }]}>{t("forget")}</Text></Tap>}
        </View>
      ))} />}
      {rules.length > 0 && <Group label={t("learnedSaid")} rows={rules.map((r) => (
        <View key={r.id} style={s.rw}>
          <View style={s.tx}>
            <Text style={[s.lbl, { color: th.ink }]} numberOfLines={2}>{r.text}</Text>
            <Text style={[s.small, { color: th.muted }]}>{ruleSub(r)}</Text>
          </View>
          <Tap onPress={() => onForget(r)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${t("dropRule")}: ${r.text}`}><Text style={[s.v, { color: th.muted }]}>{t("dropRule")}</Text></Tap>
        </View>
      ))} />}
      {/* the charts under the lists: the day slider and the kind-by-part grid */}
      {m && <Atlas key={hour ?? -1} m={m} hour={hour} />}
    </Animated.View>
  );
}

const s = StyleSheet.create({
  lab: { fontSize: 16, fontFamily: ff("300"), marginTop: 22 }, // eyebrow: light
  labTop: { marginTop: 0, marginBottom: 6 },
  calm: { marginTop: 22, fontSize: 16, fontFamily: ff("400"), lineHeight: 23 },
  art: { marginTop: 18, height: 236, borderRadius: 34, overflow: "hidden", borderWidth: 1 },
  in: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, padding: 22, paddingBottom: 20 },
  head: { flexDirection: "row", alignItems: "center", gap: 14 },
  headTx: { flex: 1, minWidth: 0 },
  artT: { fontSize: 26, lineHeight: 31, fontFamily: fd("300"), letterSpacing: -0.26 },
  artMeta: { marginTop: 2, fontSize: 15, lineHeight: 20, fontFamily: ff("400") },
  grpH: { marginTop: 22, marginHorizontal: 4, marginBottom: 8, fontSize: 14, lineHeight: 19, fontFamily: ff("400") },
  grp: { borderRadius: 22, borderWidth: 1, overflow: "hidden" },
  sep: { position: "absolute", top: 0, left: 16, right: 0, height: 1 },
  rw: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 10, paddingHorizontal: 16 },
  tx: { flex: 1, minWidth: 0 },
  v: { fontSize: 17, lineHeight: 22, fontFamily: ff("400") }, // .rw .v
  lbl: { flex: 1, minWidth: 0, fontSize: 17, lineHeight: 22, fontFamily: ff("400") },
  small: { marginTop: 1, fontSize: 14, lineHeight: 19, fontFamily: ff("400") },
  find: { marginTop: 12, borderWidth: 1, borderRadius: 22, paddingVertical: 16, paddingHorizontal: 18, gap: 10 }, // calm.html .find: a bordered card per finding
  findT: { fontSize: 17, lineHeight: 23, fontFamily: ff("500") },
  mx: { marginTop: 14, gap: 3 }, // inside the card: 52 head + 14 + 18 + 4 x (20 + 3) fits the 236 with its padding
  mxRow: { flexDirection: "row", alignItems: "center", gap: 3 },
  mxLab: { width: 42 },
  mxDay: { flex: 1, fontSize: 12, fontFamily: ff("500"), textAlign: "center" },
  cell: { flex: 1, height: 20, borderRadius: 5 },
});
