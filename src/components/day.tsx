import { bolded } from "@/components/bold";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text, View, type ScrollViewInstance } from "react-native";
import { GestureDetector, ScrollView, usePanGesture } from "react-native-gesture-handler";
import Animated, { clamp, Easing, FadeInDown, FadeInUp, interpolate, Extrapolation, useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import { Icon, Logo, scrolling, seedOf } from "@/components/art";
import { Current } from "@/components/current";
import { AllDone } from "@/components/nowcard";
import { addDays, carried, hhmm, keptOn, keptSpan, live, mondayOf, onDay, parents, shown, startOfDay, type Hols } from "@/components/cal";
import type { Item } from "@/components/menu";
import { type Drag, Row, subOf } from "@/components/row";
import { repeatText } from "@/components/detail-html";
import { foldRepeats } from "@/components/fold";
import { found, parse, PART_VI, type Query } from "@/lib/find";
import { fadeIn, fadeOut, glide, Tap, settle, EASE } from "@/components/tap";
import { Stripes } from "@/components/week";
import { t } from "@/lib/i18n";
import { capOf, worked } from "@/lib/rest";
import type { Overlap } from "@/lib/overlap";
import { useTheme, font, space, ff, motion, type TypeName } from "@/lib/theme";
import type { Move, Rule, Task, Warn } from "@/lib/types";
import { dayLabel, day as dayName, when } from "@/lib/when";
import { typeOf } from "@/planner";
import { GRACE } from "@/planner/policy";

// COMMIT is far enough that the ring visibly fills before the check (~170px of finger travel).
const PULL_MAX = 140, COMMIT = 56, RING_C = 2 * Math.PI * 7;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Finger drag to content pull: near linear at first, asymptote at PULL_MAX (day-pull.tsx in zenflow). */
function rubberBand(x: number) {
  "worklet";
  return Math.sign(x) * PULL_MAX * (1 - 1 / ((Math.abs(x) * 0.55) / PULL_MAX + 1));
}
/** -1 previous (pulled down), 1 next (pulled up), 0 snap back. A quick flick commits past a small pull. */
function pullStep(pull: number, vy: number, at: number): -1 | 0 | 1 {
  "worklet";
  const a = Math.abs(pull);
  return a >= at || (Math.abs(vy) > 900 && a > at * 0.6) ? (pull > 0 ? -1 : 1) : 0;
}

// Peek pill (views.html .peek): ink pill with a progress ring, vermilion check once past the threshold.
function Peek({ label, side, pull, live, at, style }: { label: string; side: 1 | -1; pull: SharedValue<number>; live: SharedValue<number>; at: number; style: object }) {
  const th = useTheme();
  const box = useAnimatedStyle(() => {
    const p = pull.get(), grow = interpolate(Math.abs(p), [4, at * 0.35], [0, 1], Extrapolation.CLAMP);
    // `live` off once a step commits: the parked content (pull ±0.3 view) must not light the far pill red
    return { opacity: Math.sign(p) === side ? grow * live.get() : 0, transform: [{ scale: 0.92 + 0.08 * grow }] };
  });
  // Each style reads `pull` itself: Reanimated only subscribes to shared values in the worklet's own closure, not a helper's.
  const wash = useAnimatedStyle(() => ({ opacity: withTiming(Math.abs(pull.get()) >= at ? 1 : 0, { duration: 140 }) }));
  const tick = useAnimatedStyle(() => { const o = Math.abs(pull.get()) >= at; return { opacity: o ? 1 : 0, transform: [{ scale: settle(o ? 1 : 0.4, 160) }] }; });
  const ringStyle = useAnimatedStyle(() => ({ opacity: Math.abs(pull.get()) >= at ? 0 : 1 }));
  const labelStyle = useAnimatedStyle(() => ({ color: Math.abs(pull.get()) >= at ? "#fff" : th.bg })); // white on teal (ui.css .peek.done)
  const ring = useAnimatedProps(() => ({ strokeDasharray: `${(RING_C * clamp(Math.abs(pull.get()) / at, 0, 1)).toFixed(2)} ${RING_C}` }));
  return (
    <Animated.View pointerEvents="none" style={[s.peek, style, box, { backgroundColor: th.ink }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 99, backgroundColor: th.art.lecture.b }, wash]} />
      <View style={s.pr}>
        <Animated.View style={ringStyle}>
          <Svg width={18} height={18} viewBox="0 0 18 18">
            <Circle cx={9} cy={9} r={7} fill="none" stroke={th.bg} strokeOpacity={0.3} strokeWidth={2} />
            <AnimatedCircle cx={9} cy={9} r={7} fill="none" stroke={th.bg} strokeWidth={2} strokeLinecap="round" transform="rotate(-90 9 9)" animatedProps={ring} />
          </Svg>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, s.mid, tick]}><Icon name="check" size={18} color="#fff" w={2} /></Animated.View>
      </View>
      <Animated.Text style={[s.peekT, labelStyle]}>{label}</Animated.Text>
    </Animated.View>
  );
}

/**
 * Vertical pull at the list edges steps to the previous / next day (zenflow day-pull.tsx, compact).
 * The pan runs beside the native scroll; content rubber-bands, then slides out and the new day slides in.
 */
export function DayPull({ dayKey, onStep, prevLabel, nextLabel, enabled, children }: {
  dayKey: number; onStep: (d: -1 | 1) => void; prevLabel: string; nextLabel: string; enabled: boolean; children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const at = COMMIT;
  const list = useRef<ScrollViewInstance>(null);
  const stepRef = useRef(onStep);
  useEffect(() => { stepRef.current = onStep; });
  const scrollY = useSharedValue(0), contentH = useSharedValue(0), viewH = useSharedValue(0);
  const pull = useSharedValue(0), anchor = useSharedValue(0), fade = useSharedValue(1), crossed = useSharedValue(false), live = useSharedValue(1);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);

  const slideIn = useCallback(() => {
    if (!pending.current) return;
    clearTimeout(pending.current);
    pending.current = null;
    pull.set(settle(0));
    fade.set(withTiming(1, { duration: motion.fast, easing: Easing.out(Easing.cubic) }));
  }, [pull, fade]);
  // The timeout shows the list again if the parent ignored the step.
  const commit = useCallback((d: -1 | 1) => {
    clearTimeout(pending.current ?? undefined);
    pending.current = setTimeout(slideIn, 600);
    list.current?.scrollTo({ y: 0, animated: false });
    stepRef.current(d);
  }, [slideIn]);
  useEffect(() => slideIn(), [dayKey, slideIn]);
  useEffect(() => () => clearTimeout(pending.current ?? undefined), []);
  const tick = useCallback(() => void Haptics.selectionAsync().catch(() => {}), []);

  const pan = usePanGesture({
    enabled,
    activeOffsetY: [-8, 8],
    failOffsetX: [-12, 12],
    onActivate: () => { "worklet"; anchor.set(0); live.set(1); },
    onUpdate: (e) => {
      "worklet";
      const top = scrollY.get() <= 0, end = scrollY.get() >= contentH.get() - viewH.get() - 1;
      if (!top && !end) anchor.set(e.translationY); // mid-list drags keep the anchor on the finger
      const x = e.translationY - anchor.get();
      pull.set((top && x > 0) || (end && x < 0) ? rubberBand(x) : 0);
      const over = Math.abs(pull.get()) >= at;
      if (over !== crossed.get()) { crossed.set(over); if (over) scheduleOnRN(tick); }
    },
    onDeactivate: (e) => {
      "worklet";
      const step = pullStep(pull.get(), e.velocityY, at);
      if (step === 0) { pull.set(settle(0)); return; }
      live.set(withTiming(0, { duration: 120 }));
      const out = -step * 0.3 * viewH.get();
      fade.set(withTiming(0, { duration: motion.fast, easing: Easing.in(Easing.cubic) }));
      pull.set(withTiming(out, { duration: motion.fast, easing: Easing.in(Easing.cubic) }, (done) => {
        if (!done) return;
        pull.set(-out); // hidden on the far side until the new day renders
        scheduleOnRN(commit, step);
      }));
    },
  });
  const body = useAnimatedStyle(() => ({ transform: [{ translateY: pull.get() }], opacity: fade.get() }));
  return (
    <GestureDetector gesture={pan}>
      <View style={s.fill}>
        <ScrollView
          ref={list} simultaneousWith={pan} bounces={false} scrollEventThrottle={100} showsVerticalScrollIndicator={false}
          automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
          onScroll={(e) => scrollY.set(e.nativeEvent.contentOffset.y)} // 100 ms is enough: the edge test only reads it when a drag starts, and the end events below make it exact
          onScrollBeginDrag={() => scrolling.set(true)}
          onScrollEndDrag={(e) => { scrollY.set(e.nativeEvent.contentOffset.y); if (!e.nativeEvent.velocity?.y) scrolling.set(false); }}
          onMomentumScrollEnd={(e) => { scrollY.set(e.nativeEvent.contentOffset.y); scrolling.set(false); }}
          onLayout={(e) => viewH.set(e.nativeEvent.layout.height)}
          onContentSizeChange={(_, h) => contentH.set(h)}
          accessibilityActions={[{ name: "increment", label: nextLabel }, { name: "decrement", label: prevLabel }]}
          onAccessibilityAction={(e) => stepRef.current(e.nativeEvent.actionName === "increment" ? 1 : -1)}
        >
          <Animated.View style={[s.pad, body]}>{children}</Animated.View>
        </ScrollView>
        <Peek label={prevLabel} side={1} pull={pull} live={live} at={at} style={{ top: insets.top + 2 }} />
        <Peek label={nextLabel} side={-1} pull={pull} live={live} at={at} style={{ bottom: 150 }} />
      </View>
    </GestureDetector>
  );
}

/** Right chevron that springs a quarter turn down when open; `down` starts pointing down and flips up (the Done group, views.html). */
export function Chevron({ open, color, size = 14, down }: { open: boolean; color: string; size?: number; down?: boolean }) {
  const turn = down ? 180 : 90;
  const r = useSharedValue(open ? turn : 0);
  useEffect(() => { r.set(settle(open ? turn : 0)); }, [open, r, turn]);
  const st = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.get().toFixed(2)}deg` }] }));
  return <Animated.View style={st}><Icon name={down ? "down" : "right"} size={size} color={color} /></Animated.View>;
}

export type RowActions = {
  onStartNow?: (x: Task) => void; // Bắt đầu on a "Quá giờ" row: the block starts now
  onToggle: (x: Task) => void; onTitle: (x: Task, title: string) => void; onTime: (x: Task, at: Date) => void; onEnd?: (x: Task, at: Date) => void; onOpen: (x: Task) => void; itemsFor: (x: Task) => Item[]; onHold: (x: Task, bottom: number, top: number) => void; lifted?: string; onSwipeDelete: (x: Task, bottom?: number, top?: number) => void;
  drag?: Drag; // week and month: hold a row and move it onto another day
};

// The list under the card / week / month: rows, overlap cards, the collapsed Done group.
// 90 -> "1h30p", 100 -> "1h45p": quarter hours.
export const mins = (n: number) => {
  const q = Math.round(n / 15) * 15, h = Math.floor(q / 60), m = q % 60;
  return h === 0 ? t("minsN", { n: Math.max(15, q) }) : m === 0 ? t("hoursN", { h }) : m === 30 ? t("hoursHalf", { h }) : t("hoursMins", { h, n: m });
};

// `trail`: sub lines by task id, built once per refresh. `moves`: unseen, for ghosts. `warns`: today only.
// "5 việc, 1 tiết học": the done day's count, as the header says it.
const doneCount = (xs: Task[]) => {
  const l = xs.filter((x) => typeOf(x) === "lecture").length, a = xs.length - l;
  return [a ? t("nTasks", { n: a }) : "", l ? t("nLectures", { n: l }) : ""].filter(Boolean).join(", ");
};
// Rows under "Sắp tới" carry their day; an assignment's due line already says it.
const soonSub = (x: Task, now: number, all: Task[]) => {
  const ty = typeOf(x), sub = subOf(x, ty, now, all);
  // Every row says which day it is on (the list spans days): "T2, Hạn 23:00", and a deadline on another day carries its own date.
  return [x.start !== undefined ? dayName(x.start, now) : undefined, sub].filter(Boolean).join(", ");
};

/** .rest in views.html: takes the art card's slot so the layout never collapses. */
// art: the card is a line-field art card with white text (calm.html "Day, enough"); its palette is the caller's, the field seed follows the title.
// icon: a leaf set inline before the title (calm.html "Day, enough"), in place of the corner logo.
export function RestCard({ lab, title, sub, leaf = "line", h = 220, art, icon }: { lab?: string; title: string; sub: string; leaf?: "line" | "color"; h?: number; art?: TypeName; icon?: "leaf" }) {
  const th = useTheme();
  const tone = art ? th.onart : th.ink, muted = art ? th.onart : th.muted;
  // Light text on a bright art field: a soft shadow keeps it readable (the field is a gradient, not a flat colour).
  const shadow = art ? { textShadowColor: "rgba(0,0,0,0.3)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 } : undefined;
  return (
    <View style={[s.rest, art ? s.restArt : { backgroundColor: th.chip }, { minHeight: h }]}>
      {art && <Current mode="now" kind={art} seed={seedOf(title)} />}
      {!!lab && <Text style={[s.lab, { color: muted }, shadow]}>{lab}</Text>}
      {icon ? null : <View style={s.restLf}><Logo size={52} mode={leaf} color={tone} /></View>}
      <Text style={[s.restT, { color: tone }, shadow]}>{icon && <Icon name={icon} size={24} color={tone} w={1.8} />}{icon && " "}{title}</Text>
      <Text style={[s.restS, { color: muted }, shadow]}>{bolded(sub, { color: tone })}</Text>
    </View>
  );
}

/** The day's path (mockups currents.js hydrate): a curve through the centres of the rows, behind their dots. ys: each row's centre. */
function Trail({ ys, dark }: { ys: number[]; dark: boolean }) {
  if (ys.length < 2) return null;
  let d = `M11 ${ys[0]}`;
  for (let k = 1; k < ys.length; k++) d += ` C ${k % 2 ? 4 : 18} ${ys[k] - 30}, ${k % 2 ? 18 : 4} ${ys[k] - 22}, 11 ${ys[k]}`;
  return (
    <Svg pointerEvents="none" style={{ position: "absolute", left: 0, top: 0 }} width={22} height={ys[ys.length - 1] + 20}>
      {/* the mockup's ink and night hairlines (no theme token for these alphas); night: a wide faint stroke stands in for drop-shadow(0 0 4px #4f8dff) */}
      {dark && <Path d={d} stroke="rgba(79,141,255,.22)" strokeWidth={6} strokeLinecap="round" fill="none" />}
      <Path d={d} stroke={dark ? "rgba(79,141,255,.55)" : "rgba(19,33,58,.28)"} strokeWidth={1.4} fill="none" />
    </Svg>
  );
}

/** .inl in views.html: a small note in place of rows. */
function Inl({ title, sub }: { title: string; sub?: string }) {
  const th = useTheme();
  return (
    <View style={[s.inl, { backgroundColor: th.chip }]}>
      <Logo size={34} mode="line" color={th.ink} />
      <View style={{ flex: 1 }}>
        <Text style={[s.inlB, { color: th.ink }]}>{title}</Text>
        {!!sub && <Text style={[s.inlS, { color: th.muted }]}>{bolded(sub, { color: th.ink })}</Text>}
      </View>
    </View>
  );
}

/** First launch (views.html "Day, first launch"): the space teaches, three lines you could say and the school link. */
export function First({ onSchool }: { onSchool: () => void }) {
  const th = useTheme();
  return (
    <Animated.View entering={fadeIn}>
      <RestCard lab={t("startLab")} title={t("startT")} sub={t("startSub")} h={168} />
      <Text style={[s.lab, { color: th.muted, marginTop: 22 }]}>{t("trySay")}</Text>
      <View style={{ marginTop: 10, gap: 8 }}>
        {(["try1", "try2", "try3"] as const).map((k) => (
          <View key={k} style={[s.say, { borderColor: th.line }]}>
            <Icon name="mic" size={18} color={th.ink} w={2} />
            <Text style={[s.sayT, { color: th.muted }]}>“<Text style={{ color: th.ink, fontFamily: ff("500") }}>{t(k)}</Text>”</Text>
          </View>
        ))}
      </View>
      <Tap onPress={onSchool} style={[s.lab2, { marginTop: 22 }]} scale={0.98} accessibilityRole="link">
        <Text style={[s.lab, { color: th.muted }]}>{t("fromSchool")}</Text>
        <Icon name="right" size={18} color={th.muted} />
      </Tap>
    </Animated.View>
  );
}

export const TYPE_KEY = { exam: "gotExam", exam_prep: "gotExamPrep", lecture: "gotLecture", assignment: "gotAssignment", assignment_prep: "gotAssignmentPrep", busy: "gotBusy", plan: "gotPlan" } as const;
const STATUS_KEY = { live: "gotLive", done: "gotDone", late: "gotLate" } as const;
/** views.html "Search, understood": the filters Zen read, as one muted line ("Bài thi · 23 đến 29/11"). Words alone say nothing. */
export function gotLine(q: Query, now: number) {
  const today = startOfDay(now), dm = (ms: number) => { const d = new Date(ms); return `${d.getDate()}/${d.getMonth() + 1}`; };
  const dayText = ([a, b]: [number, number]) => {
    if (b === addDays(a, 1)) return a === today ? t("today") : a === addDays(today, 1) ? t("tomorrow") : a === addDays(today, -1) ? t("yesterday") : dayName(a, now);
    const z = addDays(b, -1);
    return t("rangeTo", { a: new Date(a).getMonth() === new Date(z).getMonth() ? new Date(a).getDate() : dm(a), b: dm(z) });
  };
  return [
    ...[...new Set(q.types.map((c) => c.type))].map((ty) => t(TYPE_KEY[ty])),
    ...q.days.map((r) => (q.due ? t("gotDue", { d: dayText(r) }) : dayText(r))),
    q.due && !q.days.length ? t("gotDueAny") : "",
    q.part ? t("gotPart", { p: PART_VI[q.part.key] ?? q.part.key }) : "",
    q.at !== undefined ? t("gotAt", { t: hhmm(new Date(2000, 0, 1, 0, q.at).getTime()) }) : "",
    q.status ? t(STATUS_KEY[q.status]) : "",
    q.repeat ? t("gotRepeat") : "",
  ].filter(Boolean).join(" · ");
}

/** views.html "Search": the query read like a spoken line; matching rows by day, one per series, matched words tinted. */
export function Found({ tasks, q: raw, now, ...act }: RowActions & { tasks: Task[]; q: string; now: number }) {
  const th = useTheme();
  if (!raw.trim()) return null;
  const q = parse(raw, now), today = startOfDay(now), groups = found(tasks, q, now, true), got = gotLine(q, now);
  // A said repeat names its cadence (its detail's repeat line); a prep its sitting; the rest keep the day view's sub.
  const subFor = (x: Task) => x.rrule && !x.section ? repeatText(x.rrule, x.start!) : x.forId ? subOf(x, "plan", now, tasks) : undefined;
  return (
    <>
      {!!got && <Text style={[s.got, { color: th.muted }]}>{got}</Text>}
      {!groups.length && <Inl title={t("noFound")} sub={t("noFoundSub")} />}
      {groups.map((g, k) => (
        <View key={g.day}>
          <Text style={[s.lab, { color: th.muted, marginTop: k ? 24 : got ? 22 : 28 }]}>{g.day === today ? t("today") : dayLabel(g.day)}</Text>
          <View style={{ marginTop: 6 }}>{g.xs.map((x, i) => (
            <Row key={x.id} task={x} now={now} first={i === 0 || g.xs[i - 1].id === act.lifted} done={!live(x)} hl={q} sub={subFor(x)} lifted={act.lifted === x.id} onHold={act.itemsFor(x).length ? (b, t) => act.onHold(x, b, t) : undefined} onDelete={() => act.onSwipeDelete(x)} onSeries={(b, t) => act.onSwipeDelete(x, b, t)} onToggle={() => act.onToggle(x)} onTitle={(v) => act.onTitle(x, v)} onTime={(a) => act.onTime(x, a)} onEnd={act.onEnd && ((a) => act.onEnd!(x, a))} onOpen={() => act.onOpen(x)} />
          ))}</View>
        </View>
      ))}
    </>
  );
}

const dmOf = (ms: number) => { const d = new Date(ms); return `${d.getDate()}/${d.getMonth() + 1}`; };

// `empty`: what an empty day shows (views.html). rest: the art slot's card plus what's next; week: the whole week is empty; inl: a small note in place of rows.
export function Day({ tasks, hols, day, now, activeId, overlaps, label, empty = "inl", onMove, onKeep, trail, moves, warns, onFix, rules = [], noCard, ...act }: RowActions & {
  tasks: Task[]; hols: Hols; day: number; now: number; activeId?: string; overlaps: Overlap[]; label?: string; empty?: "rest" | "inl" | "week"; onMove: (o: Overlap) => void; onKeep: (o: Overlap) => void; rules?: Rule[]; noCard?: boolean;
  trail: Record<string, string>; moves: Move[]; warns: Warn[]; onFix: (w: Warn, f: Warn["fixes"][number]) => void;
}) {
  const th = useTheme();
  const [open, setOpen] = useState(false);
  const [unfold, setUnfold] = useState<Set<string>>(new Set()); // folded repeats opened in place
  const [weekFold, setWeekFold] = useState(false);
  const [ys, setYs] = useState<Record<string, number>>({}); // each row's centre in this list, for the trail
  const end = day + 86400_000;
  const { hidden, folds } = foldRepeats(tasks, now);
  const fold = folds.filter((f) => f.first === day);
  const live_ = onDay(tasks, day).filter((x) => !hidden.has(x.id));
  const ps = parents(tasks);
  // views.html "Day, enough": today's done time plus the placed flexible work still open reaches the day's cap. Then the card leads, that work
  // folds under "Để tuần sau", and the done rows stay. Today's rest view only.
  const flex = live_.filter((x) => live(x) && !x.fixed && !ps.has(x.id) && x.start !== undefined);
  const enoughDay = empty === "rest" && !noCard && day === startOfDay(now)
    && worked(tasks, day, now) + flex.reduce((n, x) => n + (x.end !== undefined ? x.end - x.start! : x.effort * 60_000), 0) >= capOf(tasks, day, now).ms;
  const overflow = new Set((enoughDay ? flex : []).map((x) => x.id));
  const real0 = live_.filter((x) => !overflow.has(x.id) && x.id !== activeId);
  // Elapsed and not done: its own dashed box, never moved by itself (the planner holds it) and never owed: Bắt đầu runs it from now, Xong ticks it
  // (a fixed block is just over: neither).
  const elapsed = day === startOfDay(now) ? real0.filter((x) => x.start !== undefined && x.end !== undefined && x.end + GRACE <= now && !x.doneAt) : [];
  const real = real0.filter((x) => !elapsed.includes(x));
  // Ghost: moved off this day, left at its old time saying where it went.
  const ghosts = moves.filter((m) => m.from >= day && m.from < end && (m.to < day || m.to >= end) && !real.some((x) => x.id === m.id) && m.id !== activeId).flatMap((m) => {
    const x = tasks.find((a) => a.id === m.id);
    // The ghost keeps the task's length: its end moves back with its start, not to the new day.
    return x && !x.deletedAt && !x.doneAt ? [{ x: { ...x, start: m.from, end: x.end !== undefined && x.start !== undefined ? m.from + x.end - x.start : x.end }, g: m }] : [];
  });
  const rows = [...real.map((x) => ({ x, g: undefined as Move | undefined })), ...ghosts].sort((a, b) => a.x.start! - b.x.start!);
  // A spoken "để trống" window, striped in time order among the rows (magic.html 9: the kept evening shows as stripes).
  const kept = hols.has(day) ? [] : keptOn(rules, day);
  const keptBefore = (i: number) => kept.filter((r) => day + r.from * 60_000 <= (rows[i]?.x.start ?? Infinity) && (i === 0 || day + r.from * 60_000 > rows[i - 1].x.start!));
  // Work with no time yet is never hidden: past the 30-day plan it waits on its own day; inside it (no free slot) it sits on its due or
  // window day, today once that day is gone (a repeat's gone day stays missed). Muted, with its length; a tap on the time picks one.
  const today = startOfDay(now), far = day >= addDays(today, 7);
  const homeOf = (x: Task) => { const a = x.deadline ?? x.notAfter, d = a === undefined ? today : startOfDay(a - 1); return d >= today ? d : x.rrule ? undefined : today; };
  const unplacedAll = tasks.filter((x) => live(x) && x.id !== activeId && x.start === undefined && !x.fixed && !ps.has(x.id) && homeOf(x) === day);
  const unplaced = enoughDay ? [] : unplacedAll;
  const folded = enoughDay ? [...flex, ...unplacedAll] : [];
  const done = tasks.filter((x) => x.doneAt && !x.deletedAt && (x.start ?? x.doneAt) >= day && (x.start ?? x.doneAt) < end && !ps.has(x.id));
  const title = hols.get(day);
  const hol: Task | undefined = title === undefined ? undefined : { id: `hol${day}`, title, kind: "other", source: "user", fixed: "busy", effort: 0, start: day, end: day + 86400_000, createdAt: 0 };
  const hasMain = !!hol || rows.length > 0 || fold.length > 0;
  const isEmpty = !enoughDay && !activeId && !elapsed.length && !hasMain && !unplaced.length;
  const after = (from: number, to = Infinity) => shown(tasks).filter((x) => !hidden.has(x.id) && x.start! >= from && x.start! < to).sort((a, b) => a.start! - b.start!).slice(0, 3);
  const near = isEmpty && empty === "inl" ? after(Math.max(end, now))[0] : undefined;
  // The day is over from 20:00 and past its last block: only then may tomorrow show (views.html "Day, all done, night").
  // Today only: a past day is done, not "Hôm nay xong rồi", and its "tomorrow" is not what comes next.
  const over = day === startOfDay(now) && !activeId && now >= Math.max(day + 20 * 3600_000, ...[...real, ...done].map((x) => x.end ?? (x.start ?? x.doneAt!) + x.effort * 60_000));
  // "Sắp tới" is about what comes after today: a past day never lists it (today and past days read the same way).
  const next = !isEmpty || empty === "inl" || day < startOfDay(now) ? undefined : (() => {
    if (empty === "rest" && done.length) { if (!over) return undefined; const xs = onDay(tasks, end).slice(0, 3); if (xs.length) return { lab: t("tomorrow"), xs, dated: false }; }
    if (empty === "week") {
      const cur = addDays(mondayOf(now), 7); // a later week: what's left of this one first
      if (day >= cur) { const xs = after(now, cur); if (xs.length) return { lab: t("weekLeft"), xs, dated: true }; }
      return { lab: t("soon"), xs: after(Math.max(now, addDays(mondayOf(day), 7))), dated: true };
    }
    return { lab: t("soon"), xs: after(Math.max(end, now)), dated: true };
  })();
  // card.html "Night, nothing left": the rest card's sub names tomorrow's first task, once the day is over.
  const tomorrow = next?.lab === t("tomorrow") ? next.xs[0] : undefined;
  // views.html "Day, assignment sittings": a split assignment's next sitting after this day, under its own day label.
  const active = activeId ? live_.find((x) => x.id === activeId) : undefined;
  const later = [...new Set([...real, ...(active ? [active] : [])].map((x) => x.parentId).filter(Boolean))]
    .flatMap((p) => tasks.filter((x) => x.parentId === p && live(x) && x.start !== undefined && x.start >= end).sort((a, b) => a.start! - b.start!).slice(0, 1));
  const sitDay = later.length ? startOfDay(Math.min(...later.map((x) => x.start!))) : undefined;
  const sits = sitDay === undefined ? [] : later.filter((x) => startOfDay(x.start!) === sitDay).sort((a, b) => a.start! - b.start!);
  // a row under the lifted one drops its separator: the line would cut across the raised card
  const row = (x: Task, i: number, d = false, g?: Move, prev?: Task, on = day) => <Row key={x.id} task={x} now={now} tm={carried(x, day, t("allDay"))} on={on} first={i === 0 || prev?.id === act.lifted} done={d || !live(x)} trail={g ? undefined : trail[x.id]} sub={g ? t("ghostTo", { when: when(g.to, now) }) : x.forId ? subOf(x, "plan", now, tasks) : undefined} ghost={!!g} lifted={act.lifted === x.id} onHold={g || !act.itemsFor(x).length ? undefined : (b, t) => act.onHold(x, b, t)} onDelete={g ? undefined : () => act.onSwipeDelete(x)} onSeries={(b, t) => act.onSwipeDelete(x, b, t)} onToggle={() => act.onToggle(x)} onTitle={(v) => act.onTitle(x, v)} onTime={(a) => act.onTime(x, a)} onEnd={act.onEnd && ((a) => act.onEnd!(x, a))} onOpen={() => act.onOpen(x)} drag={g ? undefined : act.drag} />;
  const rowAt = ({ x, g }: (typeof rows)[number], i: number) => (
          // Wrapper outside the row's HoldMenu: inserts, moves to Done, undo and re-sorts glide instead of jumping. A moved row arrives with a lift.
          <Animated.View key={g ? `g${x.id}` : x.id} entering={trail[x.id] && !g ? FadeInUp.duration(220).easing(EASE) : fadeIn} exiting={fadeOut} layout={glide}
            onLayout={(e) => { const { y, height } = e.nativeEvent.layout, c = y + height / 2; setYs((p) => (p[x.id] === c ? p : { ...p, [x.id]: c })); }}>
            {row(x, i, false, g, rows[i - 1]?.x)}
            {overlaps.filter((o) => (o.mine.start! >= o.fixed.start! ? o.mine.id : o.fixed.id) === x.id).map((o) => (
              <Animated.View key={o.mine.id + o.fixed.id} entering={FadeInDown.duration(220).easing(EASE)} exiting={fadeOut} layout={glide} style={[s.warn, { borderColor: th.seal }]}>
                <Text style={[s.wt, { color: th.seal }]}>{t("clash")}</Text>
                <Text style={[s.wb, { color: th.muted }]}>{t("clashBody", { a: o.fixed.title, b: o.mine.title })}</Text>
                <View style={s.pills}>
                  <Tap onPress={() => onMove(o)} style={[s.pl, { backgroundColor: th.ink }]}><Text numberOfLines={1} style={[s.plt, { color: th.bg, fontFamily: ff("600") }]}>{t("overlapMine")}</Text></Tap>
                  <Tap onPress={() => onKeep(o)} style={[s.pl, { borderColor: th.line, borderWidth: 1 }]}><Text numberOfLines={1} style={[s.plt, { color: th.ink }]}>{t("overlapKeep")}</Text></Tap>
                </View>
              </Animated.View>
            ))}
          </Animated.View>
  );
  return (
    <View>
      {enoughDay && <RestCard lab={t("today")} title={t("enoughT")} sub={t("enoughSub", { n: done.length })} leaf="color" h={176} art="plan" icon="leaf" />}
      {warns.map((w, k) => {
        const late = w.deadline <= now, own = tasks.find((x) => x.id === w.id), vars = { title: w.title, need: mins(w.need), when: when(w.deadline, now), free: mins(w.free) };
        // Past due: pushing others can't help, so the one tap is "done" (often it was handed in already).
        const pills: { key: string; label: string; day?: string; go: () => void }[] = late ? (own ? [{ key: "done", label: t("warnDone"), go: () => act.onToggle(own) }] : [])
          : w.fixes.map((f) => ({ key: f.id, label: t("warnFix", { title: f.title }), day: dayName(f.start, now), go: () => onFix(w, f) }));
        return (
          <Animated.View key={w.id} entering={FadeInDown.duration(220).easing(EASE)} exiting={fadeOut} layout={glide} style={[s.warn, { borderColor: th.seal, marginTop: k ? 10 : 0 }]}>
            {/* The words open the task, so it can be found, done or deleted from the card. */}
            <Tap onPress={own ? () => act.onOpen(own) : undefined} disabled={!own} scale={0.98} accessibilityRole="button">
              <Text style={[s.wt, { color: th.seal }]}>{t(late ? "warnLate" : "warnTitle", vars)}</Text>
              <Text style={[s.wb, { color: th.muted }]}>{t(late ? "warnLateBody" : w.free < 15 ? "warnFull" : "warnBody", vars)}</Text>
            </Tap>
            {pills.length > 0 && (
              <View style={[s.pills, s.blk]}>
                {pills.map((p, i) => (
                  <Tap key={p.key} onPress={p.go} accessibilityLabel={[p.label, p.day].filter(Boolean).join(" ")} style={[s.pl, s.plBlk, i === 0 ? { backgroundColor: th.ink } : { borderColor: th.line, borderWidth: 1 }]}>
                    <Text numberOfLines={1} style={[s.plt, s.nm, i === 0 ? { color: th.bg, fontFamily: ff("600") } : { color: th.ink }]}>{bolded(p.label, i === 0 ? { fontFamily: ff("600") } : undefined)}</Text>
                    {!!p.day && <Text style={[s.plt, { opacity: 0.7, fontVariant: ["tabular-nums"] }, i === 0 ? { color: th.bg, fontFamily: ff("600") } : { color: th.ink }]}>{p.day}</Text>}
                  </Tap>
                ))}
              </View>
            )}
          </Animated.View>
        );
      })}
      {!!label && (hasMain || (isEmpty && empty === "inl")) && <Text style={[s.lab, { color: th.muted }, warns.length > 0 && { marginTop: 26 }]}>{label}</Text>}
      <View style={{ marginTop: hol || rows.length || unplaced.length ? 6 : 0 }}>
        <Trail ys={rows.map((r) => ys[r.x.id]).filter((v): v is number => v !== undefined)} dark={th.dark} />
        {hol && <Row task={hol} now={now} first allDay done={false} onToggle={() => {}} onTitle={() => {}} onTime={() => {}} onOpen={() => {}} />}
        {[...rows, undefined].map((r, i) => keptBefore(i).map((k) => (
          <Animated.View key={`k${k.id}`} entering={fadeIn} exiting={fadeOut} layout={glide} style={[s.kept, { borderColor: th.line }]} accessibilityLabel={`${k.text}, ${keptSpan(k)}`}>
            <Stripes color={th.line} />
            <Text style={[s.kt, { color: th.ink, backgroundColor: th.bg }]}>{k.text}</Text>
            <Text style={[s.ks, { color: th.muted, backgroundColor: th.bg }]}>{keptSpan(k)}</Text>
          </Animated.View>
        )).concat(r ? [rowAt(r, i)] : []))}
      </View>
      {fold.map((f) => {
        const on = unfold.has(f.key);
        const flip = () => setUnfold((p) => { const n = new Set(p); if (n.has(f.key)) n.delete(f.key); else n.add(f.key); return n; });
        return (
          <Animated.View key={`f${f.key}`} entering={fadeIn} exiting={fadeOut} layout={glide} style={{ marginTop: 6 }}>
            <Tap onPress={flip} scale={0.98} accessibilityRole="button" accessibilityState={{ expanded: on }} style={[s.fold, { borderColor: th.line }]}>
              <Text style={[s.foldT, { color: th.muted }]}>{t("foldN", { n: f.xs.length, d: dmOf(f.last) })}</Text>
            </Tap>
            {on && f.xs.map((x) => (
              <Row key={x.id} task={x} now={now} sub={dayLabel(x.start!)} onToggle={() => act.onToggle(x)} onTitle={(v) => act.onTitle(x, v)} onTime={(a) => act.onTime(x, a)} onEnd={act.onEnd && ((a) => act.onEnd!(x, a))} onOpen={() => act.onOpen(x)} onDelete={() => act.onSwipeDelete(x)} onSeries={(b, c) => act.onSwipeDelete(x, b, c)} onHold={act.itemsFor(x).length ? (b, c) => act.onHold(x, b, c) : undefined} />
            ))}
          </Animated.View>
        );
      })}
      {!!elapsed.length && (
        <Animated.View entering={fadeIn} exiting={fadeOut} layout={glide} style={{ marginTop: 28 }}>
          <Text style={[s.lab, { color: th.muted }]}>{t("elapsedLab")}</Text>
          {/* currents-views "Quá giờ": a dashed box apart from what is coming, the rows quieter, each with Bắt đầu and Xong on its right edge. */}
          <View style={[s.over, { borderColor: th.line }]}>{elapsed.map((x) => (
            <Animated.View key={`e${x.id}`} exiting={fadeOut} layout={glide} style={{ opacity: 0.82 }}>
              <Row task={x} now={now} sub={t("overSub", { time: hhmm(x.end!) })} onToggle={() => act.onToggle(x)} onTitle={(v) => act.onTitle(x, v)} onTime={(a) => act.onTime(x, a)} onEnd={act.onEnd && ((a) => act.onEnd!(x, a))} onOpen={() => act.onOpen(x)} onDelete={() => act.onSwipeDelete(x)} onSeries={(b, t) => act.onSwipeDelete(x, b, t)} onHold={act.itemsFor(x).length ? (b, t) => act.onHold(x, b, t) : undefined}
                end={!x.fixed && (
                  <View style={s.oActs}>
                    {act.onStartNow && <Tap onPress={() => act.onStartNow!(x)} scale={0.92} hitSlop={4} accessibilityRole="button" accessibilityLabel={`${t("startLab")} ${x.title}`} style={[s.oBtn, { borderColor: th.line }]}><Icon name="play" size={16} color={th.ink} /></Tap>}
                    <Tap onPress={() => act.onToggle(x)} scale={0.92} hitSlop={4} accessibilityRole="button" accessibilityLabel={`${t("markDone")} ${x.title}`} style={[s.oBtn, { backgroundColor: th.ink, borderColor: th.ink }]}><Icon name="check" size={16} color={th.bg} /></Tap>
                  </View>
                )} />
            </Animated.View>
          ))}</View>
        </Animated.View>
      )}
      {!!unplaced.length && (
        <View style={{ marginTop: 28 }}>
          <Text style={[s.lab, { color: th.muted }]}>{t(far ? "unplaced" : "noRoom")}</Text>
          <View style={{ marginTop: 6 }}>{unplaced.map((x) => (
            <Row key={`u${x.id}`} task={x} now={now} sub={x.rrule ? undefined : mins(x.effort)} /* a repeat says its cadence, as on its planned days */ onToggle={() => act.onToggle(x)} onTitle={(v) => act.onTitle(x, v)} onTime={(a) => act.onTime(x, a)} onEnd={act.onEnd && ((a) => act.onEnd!(x, a))} onOpen={() => act.onOpen(x)} onDelete={() => act.onSwipeDelete(x)} onSeries={(b, c) => act.onSwipeDelete(x, b, c)} onHold={act.itemsFor(x).length ? (b, c) => act.onHold(x, b, c) : undefined} drag={act.drag} />
          ))}</View>
          {far && <Text style={[s.got, { color: th.muted, marginTop: 6 }]}>{t("unplacedNote")}</Text>}
        </View>
      )}
      {!!folded.length && (
        <Animated.View entering={fadeIn} exiting={fadeOut} layout={glide} style={{ marginTop: 6 }}>
          <Tap onPress={() => setWeekFold(!weekFold)} scale={0.98} accessibilityRole="button" accessibilityState={{ expanded: weekFold }} style={[s.fold, { borderColor: th.line }]}>
            <Text style={[s.foldT, { color: th.muted }]}>{t("foldWeek", { n: folded.length })}</Text>
          </Tap>
          {weekFold && folded.map((x) => (
            <Row key={`w${x.id}`} task={x} now={now} sub={x.rrule ? undefined : mins(x.effort)} onToggle={() => act.onToggle(x)} onTitle={(v) => act.onTitle(x, v)} onTime={(a) => act.onTime(x, a)} onEnd={act.onEnd && ((a) => act.onEnd!(x, a))} onOpen={() => act.onOpen(x)} onDelete={() => act.onSwipeDelete(x)} onSeries={(b, c) => act.onSwipeDelete(x, b, c)} onHold={act.itemsFor(x).length ? (b, c) => act.onHold(x, b, c) : undefined} drag={act.drag} />
          ))}
        </Animated.View>
      )}
      {isEmpty && (
        <Animated.View entering={fadeIn} exiting={fadeOut} layout={glide}>
          {empty === "rest" && !noCard && done.length && !tomorrow && <AllDone title={t("allDoneT")} sub={t("allDoneSub", { n: doneCount(done) })} />}
          {empty === "rest" && !noCard && !(done.length && !tomorrow) && <RestCard art="lecture" lab={label} title={t(done.length ? (tomorrow ? "nightDoneT" : "allDoneT") : "freeDay")} sub={done.length ? (tomorrow ? t("nextMai", { time: hhmm(tomorrow.start!), title: tomorrow.title }) : t("allDoneSub", { n: doneCount(done) })) : t("freeSub")} leaf="line" />}
          {empty === "week" && <Inl title={t("weekFree")} sub={t("weekFreeSub")} />}
          {empty === "inl" && <Inl title={t("noTasks")} sub={near ? t("nearest", { when: when(near.start!, now), title: near.title }) : undefined} />}
          {next && next.xs.length > 0 && (
            <>
              <Text style={[s.lab, { color: th.muted, marginTop: empty === "week" ? 24 : 28 }]}>{next.lab}</Text>
              <View style={{ marginTop: 6 }}>{next.xs.map((x, i) => (
                <Row key={x.id} task={x} now={now} first={i === 0 || next.xs[i - 1].id === act.lifted} done={false} sub={next.dated ? soonSub(x, now, tasks) : x.forId ? subOf(x, "plan", now, tasks) : undefined} lifted={act.lifted === x.id} onHold={act.itemsFor(x).length ? (b, t) => act.onHold(x, b, t) : undefined} onDelete={() => act.onSwipeDelete(x)} onSeries={(b, t) => act.onSwipeDelete(x, b, t)} onToggle={() => act.onToggle(x)} onTitle={(v) => act.onTitle(x, v)} onTime={(a) => act.onTime(x, a)} onEnd={act.onEnd && ((a) => act.onEnd!(x, a))} onOpen={() => act.onOpen(x)} />
              ))}</View>
            </>
          )}
        </Animated.View>
      )}
      {sits.length > 0 && (
        <Animated.View entering={fadeIn} exiting={fadeOut} layout={glide}>
          <Text style={[s.lab, { color: th.muted, marginTop: 28 }]}>{dayName(sits[0].start!, now)}</Text>
          <View style={{ marginTop: 6 }}>{sits.map((x, i) => row(x, i, false, undefined, sits[i - 1], sitDay))}</View>
        </Animated.View>
      )}
      {done.length > 0 && (
        <Animated.View entering={fadeIn} layout={glide}>
          <Tap onPress={() => setOpen(!open)} style={s.lab2} scale={0.98}>
            <Text style={[s.lab, { color: th.muted }]}>{t("doneN", { n: done.length })}</Text>
            <Chevron down open={open} color={th.muted} />
          </Tap>
        </Animated.View>
      )}
      {open && done.map((x, i) => <Animated.View key={x.id} entering={fadeIn} exiting={fadeOut} layout={glide}>{row(x, i, true, undefined, done[i - 1])}</Animated.View>)}
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  pad: { padding: space.gutter, paddingTop: 0, paddingBottom: 200 }, // .scr: the safe area stands in for its 54px top
  peek: { position: "absolute", alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36, paddingLeft: 10, paddingRight: 16, borderRadius: 99, overflow: "hidden", zIndex: 15 },
  pr: { width: 18, height: 18 },
  mid: { alignItems: "center", justifyContent: "center" },
  peekT: { fontSize: font.sub, fontFamily: ff("600") },
  lab: { fontSize: font.label, fontFamily: ff("400") }, // .sec: 16, regular, muted
  fold: { flexDirection: "row", alignItems: "center", height: 48, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1 },
  foldT: { fontSize: font.sub, fontFamily: ff("500") },
  lab2: { flexDirection: "row", alignItems: "center", justifyContent: "flex-start", gap: 7, marginTop: 20, marginBottom: 6 },
  over: { marginTop: 8, paddingHorizontal: 10, borderRadius: 22, borderWidth: 1, borderStyle: "dashed" }, // "Quá giờ": apart from the day's trail
  oActs: { flexDirection: "row", gap: 8, marginLeft: 8 },
  oBtn: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  warn: { marginTop: 20, padding: 14, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1.5 },
  kept: { marginTop: 8, minHeight: 56, borderRadius: 16, borderWidth: 1, overflow: "hidden", paddingVertical: 10, paddingHorizontal: 14, justifyContent: "center", alignItems: "flex-start", gap: 2 },
  kt: { fontSize: font.md, fontFamily: ff("500"), paddingHorizontal: 4, borderRadius: 4, overflow: "hidden" },
  ks: { fontSize: 14, fontFamily: ff("500"), paddingHorizontal: 4, borderRadius: 4, overflow: "hidden" },
  wt: { fontSize: font.meta, fontFamily: ff("600") },
  wb: { marginTop: 4, fontFamily: ff(), fontSize: font.sub, lineHeight: 21 },
  pills: { flexDirection: "row", gap: 8, marginTop: 12 }, // one row: a long label shrinks its pill to an ellipsis
  blk: { flexDirection: "column" }, // heads up (magic.html 9): pills name tasks, so each is a full-width block
  plBlk: { alignSelf: "stretch", height: 44, paddingHorizontal: 18, flexDirection: "row", justifyContent: "flex-start", gap: 12 }, // name left, day right: every pill shares both edges
  nm: { flex: 1, minWidth: 0 },
  pl: { height: 40, paddingHorizontal: 16, borderRadius: 99, alignItems: "center", justifyContent: "center", flexShrink: 1, minWidth: 0 },
  plt: { fontSize: font.sub, lineHeight: 22, fontFamily: ff("500") },
  rest: { marginTop: 18, borderRadius: 28, padding: 20 },
  restArt: { borderRadius: 34, overflow: "hidden" }, // calm.html .art: 34px radius
  restLf: { position: "absolute", top: 18, right: 18 },
  restT: { marginTop: "auto", paddingRight: 58, fontSize: 24, lineHeight: 32, fontFamily: ff("500"), letterSpacing: -0.48 },
  restS: { marginTop: 6, fontSize: 17, lineHeight: 22, fontFamily: ff("500") }, // calm.html .small: 17px
  inl: { marginTop: 10, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 12 },
  inlB: { fontSize: 16, fontFamily: ff("500") },
  inlS: { marginTop: 2, fontSize: 14, fontFamily: ff("500") },
  got: { marginTop: 10, paddingLeft: 16, fontSize: 14, fontFamily: ff("500") }, // views.html .got
  say: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 13, paddingHorizontal: 16, borderRadius: 99, borderWidth: 1, borderStyle: "dashed" },
  sayT: { flex: 1, fontSize: 15, fontFamily: ff("500") },
});
