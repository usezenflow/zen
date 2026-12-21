import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Tap } from "@/components/tap";
import type { Box } from "@/components/outside";
import { Stripes, Swipe, alpha } from "@/components/week";
import { addDays, holLines, monthGrid, onDay, short, startOfDay, type Hols } from "@/components/cal";
import { useTheme, ff } from "@/lib/theme";
import type { Task } from "@/lib/types";
import { artOf } from "@/lib/art";

export function Month({ tasks, hols, selected, anchor = selected, now, onSelect, onStep, gridRef, hover }: {
  tasks: Task[]; hols: Hols; selected: number; now: number; onSelect: (day: number) => void; onStep: (d: -1 | 1) => void;
  /** anchor: the month shown, when a drag pages past the selected day's; gridRef: the day cells, measured for a drop; hover: the day under a dragged row */
  anchor?: number; gridRef?: React.Ref<Box>; hover?: number;
}) {
  const th = useTheme();
  const today = startOfDay(now);
  const { first, start, rows } = monthGrid(anchor);
  const month = new Date(first).getMonth();
  // The dots per cell, once per tasks and month, not 42 scans per render.
  const dots = useMemo(() => new Map(Array.from({ length: rows * 7 }, (_, i) => { const d = addDays(start, i); return [d, [...new Set(onDay(tasks, d).map(artOf))].slice(0, 3)] as const; })), [tasks, start, rows]);
  return (
    <Swipe onStep={onStep} stepKey={first}>
      <View style={s.mo}>
        {short.map((d, i) => <Text key={i} style={[s.w, { color: th.muted }]}>{d}</Text>)}
      </View>
      <View ref={gridRef} collapsable={false} style={s.cells}>
        {Array.from({ length: rows * 7 }, (_, i) => {
          const day = addDays(start, i);
          const out = new Date(day).getMonth() !== month;
          const hol = hols.get(day);
          const types = dots.get(day) ?? [];
          const isToday = day === today, on = day === hover;
          return (
            <Tap key={day} style={s.d} scale={0.9} onPress={() => onSelect(day)}>
              <View style={[s.n, isToday && (th.glow ? { backgroundColor: th.glow, boxShadow: `0 0 18px ${alpha(th.glow, 0.55)}` } : { backgroundColor: th.ink }), day === selected && !isToday && { borderWidth: 1.5, borderColor: th.ink }, on && { backgroundColor: th.pick, transform: [{ scale: 1.12 }] }]}>
                {!!hol && !isToday && !on && <Stripes color={th.line} gap={5} />}
                <Text style={{ fontSize: 16, fontFamily: ff(isToday ? "600" : "400"), fontVariant: ["tabular-nums"], color: isToday ? th.onAccent : on ? th.bg : out ? th.muted : th.ink, opacity: out && !on ? 0.5 : 1 }}>{new Date(day).getDate()}</Text>
              </View>
              {hol ? <Text numberOfLines={1} style={[s.hl, { color: th.muted }]}>{holLines(hol)[0]}</Text> : (
                <View style={[s.ds, out && !on && { opacity: 0.5 }]}>{types.map((ty) => <View key={ty} style={[s.dot, { backgroundColor: th.hue[ty] }, th.dark && { boxShadow: `0 0 6px ${alpha(th.hue[ty], 1)}` }]} />)}</View>
              )}
            </Tap>
          );
        })}
      </View>
    </Swipe>
  );
}

const s = StyleSheet.create({
  mo: { flexDirection: "row", marginTop: 20 }, // .mo: the weekday letters (padded below), then the day cells
  cells: { flexDirection: "row", flexWrap: "wrap", rowGap: 4 },
  w: { width: "14.2857%", textAlign: "center", fontSize: 13, fontFamily: ff("400"), paddingBottom: 6 },
  d: { width: "14.2857%", height: 54, alignItems: "center", gap: 4 },
  n: { width: 34, height: 34, borderRadius: 17, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  ds: { flexDirection: "row", gap: 3, height: 5 }, // .dots: flat kind dots, 5px
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  hl: { fontSize: 8, fontFamily: ff("600"), lineHeight: 11, height: 11, overflow: "visible", marginTop: -4.5, marginBottom: -1.5, maxWidth: "100%" }, // 11px line so the accent of "Lễ" is not clipped; net 5px like .dots
});
