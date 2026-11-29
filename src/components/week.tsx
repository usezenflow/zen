import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { Easing, Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Path, Rect } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import { artOf } from "@/lib/art";
import { addDays, holLines, keptOn, onDay, short, startOfDay, type Hols } from "@/components/cal";
import { Tap, settle } from "@/components/tap";
import { MovesPill } from "@/components/nowcard";
import type { Box } from "@/components/outside";
import { t } from "@/lib/i18n";
import { useTheme, ff, motion } from "@/lib/theme";
import type { Move, Rule, Task } from "@/lib/types";

/** Diagonal hairline stripes (.hb / .hol in ui.css): lines every `gap` px, 1.5px thick. */
// Diagonal "/" lines drawn as one path (a rotated <Pattern> renders with jagged seams on device: the "spiky" blocks).
// `period`: stripe to stripe, measured across the stripes; the svg clips to the box, so the path just covers the largest block.
const SPAN = 1200;
const diag = (period: number) => {
  const dx = period * Math.SQRT2;
  let d = "";
  for (let x = 0; x < SPAN * 2; x += dx) d += `M${x.toFixed(1)} 0L${(x - SPAN).toFixed(1)} ${SPAN}`;
  return d;
};
const D7 = diag(7), D10 = diag(10);
export function Stripes({ color, gap = 7 }: { color: string; gap?: number }) {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
      <Path d={gap === 7 ? D7 : diag(gap)} stroke={color} strokeWidth={1.5} />
    </Svg>
  );
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** color-mix(in srgb, hex pct, base) for hex colours: block fills and the night glow. */
export const mix = (hex: string, base: string, pct: number) => "#" + rgb(hex).map((v, i) => Math.round(v * pct + rgb(base)[i] * (1 - pct)).toString(16).padStart(2, "0")).join("");
export const alpha = (hex: string, a: number) => `rgba(${rgb(hex).join(", ")}, ${a})`;

/** The 135° hatch of a fixed block (.wk .b.fixed): 5pt stripes alternating two mixes of the kind's colour. */
function Hatch({ a, b }: { a: string; b: string }) {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
      <Rect width="100%" height="100%" fill={b} />
      <Path d={D10} stroke={a} strokeWidth={5} />
    </Svg>
  );
}

const tick = () => void Haptics.selectionAsync().catch(() => {});

/**
 * Horizontal swipe: -1 previous, 1 next. Fails on vertical moves so the page still scrolls.
 * The grid tracks the finger, slides out, and the new page springs in from the far side once `stepKey` changes (as DayPull).
 * slideIn=false: a change of `stepKey` from outside (a tapped tab) swaps in place; only a swipe slides.
 */
export function Swipe({ onStep, stepKey, children, slideIn = true }: { onStep: (d: -1 | 1) => void; stepKey: number; children: ReactNode; slideIn?: boolean }) {
  const tx = useSharedValue(0), w = useSharedValue(1), was = useRef(stepKey);
  useEffect(() => {
    // Stepped from outside (a drag held at the edge, "Hôm nay"): the new page slides in from the side it lies on, as a swipe's does.
    if (slideIn && Math.abs(tx.get()) < 1 && was.current !== stepKey) tx.set(Math.sign(stepKey - was.current) * w.get() * 0.35);
    was.current = stepKey;
    tx.set(settle(0));
  }, [stepKey, tx, w]);
  // Through a ref: a new onStep each parent render would rebuild the pan's config and rebind it mid-drag.
  const stepRef = useRef(onStep);
  useEffect(() => { stepRef.current = onStep; });
  const step = (d: -1 | 1) => stepRef.current(d);
  const pan = usePanGesture({
    activeOffsetX: [-20, 20],
    failOffsetY: [-14, 14],
    onUpdate: (e) => { "worklet"; tx.set(e.translationX); },
    onDeactivate: (e) => {
      "worklet";
      if (Math.abs(e.translationX) <= 50 && Math.abs(e.velocityX) <= 600) { tx.set(settle(0)); return; }
      const d = e.translationX < 0 ? 1 : -1;
      scheduleOnRN(tick);
      tx.set(withTiming(-d * w.get(), { duration: motion.fast, easing: Easing.out(Easing.cubic) }, (ok) => {
        if (!ok) return;
        tx.set(d * w.get() * 0.35); // park on the far side; the stepKey effect springs it home
        scheduleOnRN(step, d);
      }));
    },
  });
  const st = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() }],
    opacity: interpolate(Math.abs(tx.get()), [0, w.get()], [1, 0.3], Extrapolation.CLAMP),
  }));
  return (
    <GestureDetector gesture={pan}>
      <View style={{ overflow: "hidden" }} onLayout={(e) => w.set(e.nativeEvent.layout.width)}>
        <Animated.View style={st}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
}

const H0 = 7, H1 = 23, HR = 18, AREA = (H1 - H0) * HR, GRID = 4, GUT = 30; // the mockup's scale: 07 to 23, 18px an hour; GUT: the 30pt gutter before the seven days (.wk .days)
const HOURS = [9, 12, 15, 18, 21];
/** A block's top and height on the hour scale, clamped to 07-23 and never under 10pt. */
const span = (from: number, to: number) => { const a = Math.max(H0, Math.min(H1, from)), b = Math.max(a, Math.min(H1, to)); return { top: (a - H0) * HR, height: Math.max(10, (b - a) * HR - 3) }; };
const hourOf = (ts: number) => { const d = new Date(ts); return d.getHours() + d.getMinutes() / 60; };

export function Week({ tasks, hols, monday, selected, now, onSelect, onStep, rules = [], gridRef, hover, moves = [], brief = [], onMoves, onDismiss, onRebalance }: {
  tasks: Task[]; hols: Hols; monday: number; selected: number; now: number; onSelect: (day: number) => void; onStep: (d: -1 | 1) => void; rules?: Rule[];
  /** gridRef: the seven columns, measured for a drop; hover: the day under a dragged row */
  gridRef?: React.Ref<Box>; hover?: number;
  /** moves: ids not yet seen (a seal dot on each block); brief: moves not yet briefed (the pill above the grid), onMoves opens its story */
  moves?: string[]; brief?: Move[]; onMoves?: () => void; onDismiss?: () => void;
  /** onRebalance: asks for a fresh rebalance proposal for the week (the link above the grid) */
  onRebalance?: () => void;
}) {
  const th = useTheme();
  const [gw, setGw] = useState(0);
  const cw = (gw - GUT - 6 * GRID) / 7;
  const over: ReactNode[] = [];
  const today = startOfDay(now);
  // A whole empty week keeps its height as dashed slots, so the grid reads as room, not as missing.
  const nil = short.every((_, i) => !hols.has(addDays(monday, i)) && !onDay(tasks, addDays(monday, i)).length && !keptOn(rules, addDays(monday, i)).length); // a kept rule alone still fills the week
  return (
    <View>
    {!!onMoves && <MovesPill moves={brief} now={now} onOpen={onMoves} onDismiss={onDismiss} />}
    {!!onRebalance && <Tap onPress={onRebalance} accessibilityRole="button" style={{ alignSelf: "flex-end", paddingVertical: 8 }}><Text style={{ color: th.muted, fontSize: 14, fontFamily: ff("500") }}>{t("rebalWeek")}</Text></Tap>}
    <Swipe onStep={onStep} stepKey={monday}>
      <View testID="wkGrid" style={s.wk} onLayout={(e) => setGw(e.nativeEvent.layout.width)}>
        <View style={{ width: GUT }} />
        <View ref={gridRef} collapsable={false} style={s.cols}>
        {short.map((d, i) => {
          const day = addDays(monday, i);
          const hol = hols.get(day);
          const on = day === today;
          // Tasks and kept-free rule windows in time order; a rule block is striped and sized like a task of its length.
          const xs: (Task | Rule)[] = hol ? [] : [...onDay(tasks, day), ...keptOn(rules, day)]
            .sort((a, b) => ("text" in a ? day + a.from * 60_000 : a.start!) - ("text" in b ? day + b.from * 60_000 : b.start!));
          if (!nil && !hol) {
            const hrs = xs.map((x) => ("text" in x ? [x.from / 60, x.to / 60] : [hourOf(x.start!), hourOf(x.end ?? x.start! + 3_600_000)]));
            xs.forEach((x, j) => {
              const isRule = "text" in x, { top, height } = span(hrs[j][0], hrs[j][1]);
              // a clash: a block that starts inside an earlier one rides over it, 6pt right a level, cut from it by a ring of the page
              const o = hrs.slice(0, j).filter((e) => e[1] > hrs[j][0]).length;
              const pos = { left: GUT + i * (cw + GRID) + 2 + o * 6, top, width: cw - 4 - o * 6, height }, c = isRule ? th.line : th.hue[artOf(x)]; // blocks inset 2
              over.push(isRule ? (
                <Animated.View key={`r${x.id}${i}`} style={[s.b, pos, { borderWidth: 1, borderColor: th.line }]} accessibilityLabel={x.text}>
                  <Stripes color={th.line} />
                </Animated.View>
              ) : (
                <Animated.View key={`${x.id}${i}`} style={[s.b, pos, th.dark && { borderWidth: 1, borderColor: alpha(c, 0.45), boxShadow: `0 0 14px ${alpha(c, 0.3)}` }, o > 0 && { outlineWidth: 1.5, outlineColor: th.bg, outlineStyle: "solid" }]}>
                  {x.fixed ? <Hatch a={mix(c, th.bg, 0.22)} b={mix(c, th.bg, 0.12)} /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: mix(c, th.bg, th.dark ? 0.3 : 0.22) }]} />}
                  {/* the row trail's dot, until the move is seen (.wk .b.mv::after): a seal dot with a 2px ring */}
                  {moves.includes(x.id) && <View style={[s.mvRing, { backgroundColor: th.bg }]}><View style={[s.mvDot, { backgroundColor: th.pick }]} /></View>}
                </Animated.View>
              ));
            });
          }
          return (
            <Tap key={day} style={s.c} scale={0.97} onPress={() => onSelect(day)}>
              {on && <View pointerEvents="none" style={[s.tint, { backgroundColor: th.tint }]} />}
              <Text style={[s.dl, { color: th.muted }]}>{d}</Text>
              <View style={[s.d, { borderColor: day === selected && !on ? th.ink : "transparent" }, on && (th.glow ? { backgroundColor: th.glow, borderColor: th.glow, boxShadow: `0 0 18px ${alpha(th.glow, 0.55)}` } : { backgroundColor: th.ink, borderColor: th.ink }), day === hover && { backgroundColor: th.seal, borderColor: th.seal }]}>
                <Text style={[s.dn, { color: day === hover ? th.bg : on ? th.onAccent : th.ink }]}>{new Date(day).getDate()}</Text>
              </View>
              {nil ? <View style={[s.nil, { borderColor: th.line }]} /> : hol ? (
                <View style={[s.hb, { borderColor: th.line }]}>
                  <Stripes color={th.line} />
                  {holLines(hol).map((l, k) => <Text key={k} numberOfLines={k ? 1 : 3} style={[s.hl, { color: th.muted }]}>{l}</Text>)}
                </View>
              ) : <View style={s.bs} />}
            </Tap>
          );
        })}
        </View>
        {gw > 0 && (
          <View pointerEvents="none" style={s.ov}>
            {HOURS.map((h) => (
              <View key={h} style={[s.hr, { top: (h - H0) * HR }]}>
                <Text style={[s.hlab, { color: th.muted }]}>{h}</Text>
                <View style={[s.hline, { backgroundColor: th.line }]} />
              </View>
            ))}
            {over}
            {hourOf(now) >= H0 && hourOf(now) <= H1 && <View style={[s.nowL, { top: (hourOf(now) - H0) * HR, backgroundColor: th.brand }]}><View style={[s.nowD, { backgroundColor: th.brand }]} /></View>}
          </View>
        )}
      </View>
    </Swipe>
    </View>
  );
}

const s = StyleSheet.create({
  wk: { flexDirection: "row", marginTop: 20 }, // .wk: the gutter, then the seven days
  cols: { flex: 1, flexDirection: "row", gap: GRID },
  c: { flex: 1 },
  tint: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, borderRadius: 12 }, // .wk .col.today: the whole column, its day and date too
  d: { alignSelf: "center", width: 30, height: 30, borderRadius: 15, borderWidth: 1, alignItems: "center", justifyContent: "center", marginTop: 4, marginBottom: 4 }, // .wk .days b
  dl: { fontSize: 13, lineHeight: 16, height: 16, textAlign: "center", fontFamily: ff("400") },
  dn: { fontSize: 16, fontFamily: ff("500"), fontVariant: ["tabular-nums"] },
  bs: { height: AREA },
  ov: { position: "absolute", left: 0, right: 0, top: 54, height: AREA }, // 54 = weekday 16 + date 30, 4 above and below
  b: { position: "absolute", borderRadius: 9, overflow: "hidden" },
  hr: { position: "absolute", left: 0, right: 0, height: 1 }, // .wk .hr / .hl
  hlab: { position: "absolute", left: 0, width: 26, top: -8, fontSize: 12, lineHeight: 16, textAlign: "right", fontFamily: ff("400"), fontVariant: ["tabular-nums"] },
  hline: { position: "absolute", left: GUT, right: 0, height: 1 },
  nowD: { position: "absolute", left: -4, top: -3, width: 8, height: 8, borderRadius: 4 },
  nowL: { position: "absolute", left: GUT, right: 0, height: 2 }, // .wk .now
  nil: { height: AREA, borderRadius: 10, borderWidth: 1, borderStyle: "dashed" },
  hb: { height: AREA, borderRadius: 10, borderWidth: 1, overflow: "hidden", alignItems: "center", justifyContent: "center", padding: 2 },
  hl: { fontSize: 12, fontFamily: ff("600"), textAlign: "center", lineHeight: 15.6 },
  mvRing: { position: "absolute", top: 1, right: 1, width: 11, height: 11, borderRadius: 99, alignItems: "center", justifyContent: "center" },
  mvDot: { width: 7, height: 7, borderRadius: 99 },
});
