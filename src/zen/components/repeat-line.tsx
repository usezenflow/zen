import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { DropMenu } from "@/components/menu";
import { Meta } from "@/components/detail-meta";
import { repeatText } from "@/components/detail-html";
import { useTheme, ff } from "@/lib/theme";
import { t } from "@/lib/i18n";

const DAYS = [["MO", "T2"], ["TU", "T3"], ["WE", "T4"], ["TH", "T5"], ["FR", "T6"], ["SA", "T7"], ["SU", "CN"]] as const;
const PRESETS = { daily: "FREQ=DAILY", weekdays: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", weekend: "FREQ=WEEKLY;BYDAY=SA,SU" };
const daysOf = (r?: string) => (/BYDAY=([A-Z,]+)/.exec(r ?? "")?.[1] ?? "").split(",").filter(Boolean);

/** The repeat line as a dropdown: none, every day, weekdays (T2-T6), weekends, or custom days picked on seven circles. `onPick(null)` clears the repeat. */
export function RepeatLine({ rrule, base, onPick }: { rrule?: string; base: number; onPick: (rrule: string | null) => void }) {
  const th = useTheme();
  const [custom, setCustom] = useState(false), [days, setDays] = useState<string[]>(daysOf(rrule));
  const toggle = (d: string) => setDays((xs) => (xs.includes(d) ? xs.filter((x) => x !== d) : [...xs, d]));
  const done = () => { setCustom(false); if (days.length) onPick(days.length === 7 ? PRESETS.daily : `FREQ=WEEKLY;BYDAY=${DAYS.map(([d]) => d).filter((d) => days.includes(d)).join(",")}`); };
  return (
    <View>
      <DropMenu chevron label={t("repeatNone")} icon={<Meta icon="repeat" text={rrule ? repeatText(rrule, base) : t("repeatNone")} />}
        items={[
          { label: t("repeatNone"), icon: "sync", onPress: () => { setCustom(false); onPick(null); } },
          { label: t("repeatDaily"), icon: "sync", onPress: () => { setCustom(false); onPick(PRESETS.daily); } },
          { label: t("repeatWeekdays"), icon: "sync", onPress: () => { setCustom(false); onPick(PRESETS.weekdays); } },
          { label: t("repeatWeekend"), icon: "sync", onPress: () => { setCustom(false); onPick(PRESETS.weekend); } },
          { label: t("repeatCustom"), icon: "sync", onPress: () => setCustom(true) },
        ]} />
      {custom && (
        <View style={s.row}>
          {DAYS.map(([d, label]) => {
            const on = days.includes(d);
            return (
              <Pressable key={d} onPress={() => toggle(d)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={label} style={[s.dot, { borderColor: on ? th.ink : th.line, backgroundColor: on ? th.ink : "transparent" }]}>
                <Text style={[s.t, { color: on ? th.bg : th.muted, fontFamily: ff("500") }]}>{label}</Text>
              </Pressable>
            );
          })}
          <Pressable onPress={done} disabled={!days.length} accessibilityRole="button" style={{ opacity: days.length ? 1 : 0.4, paddingHorizontal: 6 }}>
            <Text style={[s.t, { color: th.ink, fontFamily: ff("600") }]}>{t("repeatDone")}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 34, paddingVertical: 6 },
  dot: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  t: { fontSize: 13, lineHeight: 18 },
});
