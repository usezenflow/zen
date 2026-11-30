import { MICRO_MIN } from "../planner/policy";
import { bolded } from "@/components/bold";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { FadeInDown, interpolate, Keyframe, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Current } from "@/components/current";
import { Mark } from "@/components/animals";
import { Icon, artOf, seedOf, type IconName } from "@/components/art";
import { hhmm } from "@/components/cal";
import { fadeIn, settle, Tap, EASE } from "@/components/tap";
import type { HoldState } from "@/components/hold";
import { lenW, t } from "@/lib/i18n";
import { kvGet, kvSet } from "@/lib/store";
import { KIND_LIST, KIND_VI, reasonText, topReason } from "@/lib/reasons";
import { useTheme, ff, fd, track } from "@/lib/theme";
import { when } from "@/lib/when";
import type { Move, Kind, Task } from "@/lib/types";
import type { Item } from "@/components/menu";

// gap: magic.html 17, a later task offered for the free time now (its label, e.g. "30p"); the circle takes it now.
export type Card = { task: Task; start?: number; end?: number; gap?: string };

// Art card (mockups/currents.css .art.now): the task's current behind the title, kind and time, and one foot row of minutes and actions.
// Thử 15p: a short ramp on a block of an hour or more; kv "now.micro" keeps it across restarts.
type Micro = { id: string; startedAt: number; endsAt: number };
const MICRO_KEY = "now.micro";
const parseMicro = (v: string | null): Micro | null => { try { return v ? JSON.parse(v) : null; } catch { return null; } };

// views.html "Day, next up": a flexible block not started yet offers Bắt đầu (onStart: that sitting moves to now) and Xong.
// onKind: the kind chip's tap, with the chip's window top and bottom so the caller can open the kind menu beside it.
export type KindPick = (task: Task, x: number, top: number, bottom: number) => void;
// onMore: the "⋯" beside Xong while a block is under way, with the button's window top and bottom; the caller opens Thêm giờ / Dừng there.
// A block not begun offers only Xong (done early, no tick owed later) and Bắt đầu; an overdue block is never the card (day.tsx lists it under "Quá giờ").
export function NowCard({ card, onDone, onStart, onOpen, onMicroRest, onMicro, onKind, onMore, still }: { still?: boolean; card: Card; onDone: () => void; onStart?: () => void; onOpen?: () => void; onMicroRest?: (minutes: number) => void; onMicro?: (id?: string) => void; onKind?: KindPick; onMore?: (top: number, bottom: number, right: number) => void }) {
  const th = useTheme();
  const [now, setNow] = useState(() => Date.now());
  const [micro, setMicro] = useState<Micro | null>(null);
  useEffect(() => { // the meter fills continuously: a slow ticker is smooth enough for a 2 px line; paused while a sheet or the keyboard is up
    if (still) return;
    const tick = () => setNow(Date.now());
    const t0 = setTimeout(tick, 0);
    const i = setInterval(tick, 3000);
    return () => { clearTimeout(t0); clearInterval(i); };
  }, [still]);
  const { task, start = 0, end = 0 } = card;
  useEffect(() => { let live = true; kvGet(MICRO_KEY).then((v) => { if (!live) return; const m = parseMicro(v); setMicro(m); onMicro?.(m?.id === task.id ? task.id : undefined); }).catch(() => {}); return () => { live = false; }; }, [task.id, onMicro]);
  const saveMicro = (m: Micro | null) => { setMicro(m); onMicro?.(m?.id === task.id ? task.id : undefined); kvSet(MICRO_KEY, JSON.stringify(m)).catch(() => {}); };
  const going = !card.gap && start <= now && now < end;
  const mic = micro?.id === task.id ? micro : null; // a try on another task is not this card's
  const micDone = !!mic && now >= mic.endsAt;
  const p = mic ? Math.max(0, Math.min(1, (now - mic.startedAt) / (mic.endsAt - mic.startedAt))) : going ? Math.max(0, Math.min(1, (now - start) / (end - start))) : 0;
  const mins = Math.max(1, Math.round((going ? end - now : end - start) / 60000));
  const left = Math.max(1, Math.ceil(((mic?.endsAt ?? 0) - now) / 60000));
  const moving = !going && !task.fixed && !card.gap && !!onStart;
  // The foot's figure: the minutes left in a block under way, else its start time; the line beside it says the rest.
  // currents.html "In progress": "42" with "phút" beside it; what is left moves up to the meta line ("Đang làm · còn lại đến 15:00")
  const big = mic ? (micDone ? t("microFull", { n: MICRO_MIN }) : t("nMin", { n: left })) : going ? String(mins) : card.gap ? lenW(mins) : hhmm(start);
  const small = mic ? (micDone ? t("microSub") : t("until", { time: hhmm(mic.endsAt) })) : going ? t("minWord") : card.gap ? "" : t("nMin", { n: mins }); // the gap card keeps its foot to the length and the two buttons: "11h45p trống" crowded them out
  // an unscheduled offer says what it is due, not "next": "Hạn hôm nay 23:59"
  const due = card.gap && task.deadline !== undefined ? t("dueAt", { t: when(task.deadline, now).replace(/^(Hôm|Ngày)/, (c) => c.toLowerCase()) }) : undefined;
  const doing = going && !mic;
  const label = doing ? t("leftUntil", { time: hhmm(end) }) : due ?? t(going || mic ? "doingNow" : "nextUp");
  const moreAt = useRef<ComponentRef<typeof View>>(null);
  const pal = artOf(task);
  return (<>
    <View style={[s.art, { backgroundColor: th.well, borderColor: th.dark ? th.artLine : th.line }]}>
      <Current mode="now" kind={pal} seed={seedOf(task.id)} still={still} />
      {onOpen && <Tap onPress={onOpen} testID="nowOpen" accessibilityRole="button" accessibilityLabel={task.title} style={StyleSheet.absoluteFill} />}
      <Text numberOfLines={2} style={[s.t, { color: th.ink }]}>{task.title}</Text>
      <View style={s.mt}>
        {doing ? <View style={s.kc}><View style={[s.kDot, { backgroundColor: th.hue[pal] }, th.dark && { shadowColor: th.hue[pal], shadowOpacity: 1, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } }]} /><Text numberOfLines={1} style={[s.kind, { color: th.muted }]}>{t("doingNow")}</Text></View>
          : onKind && !card.gap ? <KindChip task={task} onKind={onKind} /> : <Text numberOfLines={1} style={[s.kind, { color: th.muted }]}>{kindName(task.kind)}</Text>}
        <Text style={[s.kind, { color: th.muted }]}>·</Text>
        <Text numberOfLines={1} style={[s.kind, { color: th.muted, flexShrink: 1 }]}>{label}</Text>
      </View>
      {(going || !!mic) ? <Marks p={p} len={mic ? mic.endsAt - mic.startedAt : end - start} hue={th.hue[pal]} />
        : !card.gap && start > now && start - now <= 3600_000 && <Soon ms={start - now} />}
      <View style={s.foot}>
        <View style={s.bigRow}>
          <Rise text={big} style={[s.big, { color: th.ink }]} />
          {!!small && <Text numberOfLines={1} style={[s.small, { color: th.muted }]}>{small}</Text>}
        </View>
        <View style={s.acts}>
          <>
            {/* mockups .acts: not begun, Xong as the outline pill (done early), Bắt đầu as the one round solid play button */}
            {card.gap && onStart && <Pill icon="check" label={t("markDone")} a11y={t("markDone")} testID="nowDoneEarly" onPress={onDone} />}
            {/* under way: "⋯" holds Thêm giờ and Dừng, Xong stays the one solid button */}
            {doing && !task.fixed && onMore && <View ref={moreAt} collapsable={false}><Pill iconOnly icon="more" a11y={t("moreActs")} testID="nowMore" onPress={() => moreAt.current?.measureInWindow((x, y, w, h) => onMore(y, y + h, x + w))} /></View>}
            {!moving && !micDone && (!task.fixed || !!card.gap) && (card.gap && onStart
              ? <Pill solid iconOnly icon="play" a11y={t("startLab")} testID="nowStartEarly" onPress={onStart} />
              : <Pill solid icon="check" label={t("markDone")} a11y={t("markDone")} testID="nowDone" onPress={onDone} />)}
            {mic && micDone ? <>
              <Pill icon="clock" label={t("microRest")} a11y={t("microRest")} onPress={() => { saveMicro(null); onMicroRest?.(MICRO_MIN); }} />
              {onStart && <Pill solid icon="play" label={t("microGo")} a11y={t("microGo")} onPress={() => { saveMicro(null); onStart(); }} />}
            </> : <>
              {moving && <Pill icon="check" label={t("markDone")} a11y={t("markDone")} testID="nowDoneEarly" onPress={onDone} />}
              {moving && onStart && <Pill solid iconOnly icon="play" a11y={t("startLab")} testID="nowStart" onPress={onStart} />}
            </>}
          </>
        </View>
      </View>
    </View>
  </>);
}

// Time as marks, not a bar (currents-views "Marks"). Under way: one mark per slice of the block; the spent ones sink to a hairline,
// what is left stands in ink, and the mark for now is taller in the kind's hue, so the row burns down from the left like a fuse.
const MARKS_MAX = 30;
function Marks({ p, len, hue }: { p: number; len: number; hue: string }) {
  const th = useTheme();
  const n = Math.max(6, Math.min(MARKS_MAX, Math.round(len / 300_000))); // a mark per 5 minutes, 6 to 30 of them
  const gone = Math.min(n - 1, Math.floor(p * n));
  return (
    <View testID="fill" pointerEvents="none" accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 1, now: p }} style={s.marks}>
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={[s.mark, i < gone ? { height: 4, backgroundColor: th.dark ? "rgba(233,238,247,.22)" : "rgba(19,33,58,.2)" }
          : i === gone ? [s.markNow, { backgroundColor: hue }, th.dark && { shadowColor: hue, shadowOpacity: 1, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } }]
          : { backgroundColor: th.ink }]} />
      ))}
    </View>
  );
}

// Coming up within the hour: one hollow dot per 5 minutes until the start, each going out as it passes; nothing to fill yet.
function Soon({ ms }: { ms: number }) {
  const th = useTheme();
  const n = Math.max(1, Math.ceil(ms / 300_000));
  return (
    <View testID="soon" pointerEvents="none" accessible accessibilityLabel={t("startsIn", { n: Math.max(1, Math.round(ms / 60_000)) })} style={s.marks}>
      {Array.from({ length: n }, (_, i) => <View key={i} style={[s.dotSoon, { borderColor: th.ink }]} />)}
      <Text style={[s.soonT, { color: th.muted }]}>{t("startsIn", { n: Math.max(1, Math.round(ms / 60_000)) })}</Text>
    </View>
  );
}

// Pill (mockups/currents.css .pill): 52 high, 1 px line on the page, or the ink-filled .solid one; .icon-only is 52 wide.
function Pill({ label, icon, solid, iconOnly, a11y, testID, onPress }: { label?: string; icon?: IconName; solid?: boolean; iconOnly?: boolean; a11y: string; testID?: string; onPress?: () => void }) {
  const th = useTheme();
  const fg = solid ? th.onAccent : th.ink;
  return (
    <Tap onPress={onPress} scale={0.94} hitSlop={6} testID={testID} accessibilityRole="button" accessibilityLabel={a11y}
      style={[s.pill, iconOnly && s.pillIcon, solid ? { backgroundColor: th.ink, borderColor: "transparent" } : { backgroundColor: th.pillBg, borderColor: th.pillLine }]}>
      {icon && <Icon name={icon} size={iconOnly && icon === "play" ? 22 : 18} color={fg} />}
      {!iconOnly && !!label && <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={[s.pillT, { color: fg }]}>{label}</Text>}
    </Tap>
  );
}

// calm.html .kc: the kind as a pill beside the label; the caller opens the kind menu from its window position.
const cap1 = (x: string) => x[0].toUpperCase() + x.slice(1);
export const kindName = (k: Kind) => (k === "other" ? t("kindOther") : cap1(KIND_VI[k]));
// The kind menu the detail screen and the home card share (same names, same order); pick gets the chosen kind. Busy is never picked here:
// a busy block turns into a plan when a flexible line is said about it (a due date, a part of the day), and a plan stays a plan.
export const kindItems = (pick: (k: Kind) => void): Item[] => KIND_LIST.map((k) => ({ label: kindName(k), icon: k, onPress: () => pick(k) }));
// mockups .kind: a 7 px dot in the kind's hue (night: with a glow), then the kind's name; a tap opens the kind menu.
function KindChip({ task, onKind }: { task: Task; onKind: KindPick }) {
  const th = useTheme();
  const at = useRef<ComponentRef<typeof View>>(null);
  const hue = th.hue[artOf(task)];
  // The menu opens at the root (over the list and the mic), under the chip and left-aligned with it, like the detail screen's dropdown.
  return (
    <View ref={at} style={s.kcWrap}>
      <Tap onPress={() => at.current?.measureInWindow((x, y, _w, h) => onKind(task, x, y, y + h))} scale={0.94} hitSlop={7} accessibilityRole="button" accessibilityLabel={t("kindChange")} style={s.kc}>
        <View style={[s.kDot, { backgroundColor: hue }, th.dark && { shadowColor: hue, shadowOpacity: 1, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } }]} />
        <Text numberOfLines={1} style={[s.kind, { color: th.muted, flexShrink: 1 }]}>{kindName(task.kind)}</Text>
        <Icon name="down" size={13} color={th.muted} />
      </Tap>
    </View>
  );
}

// Odometer: each digit is keyed by position and value, so only the digits that change rise in from below.
function Rise({ text, style }: { text: string; style: object }) {
  const parts = text.split(/(\d)/).filter(Boolean);
  return (
    <View style={s.rise} accessible accessibilityLabel={text}>
      {parts.map((c, i) => <Animated.Text key={`${i}${c}`} entering={FadeInDown.duration(220).easing(EASE).delay(i * 40)} style={style}>{c}</Animated.Text>)}
    </View>
  );
}

// Each new word fades in rising 4px (views.html "Day, listening").
const HINTS = ["try1", "try2", "try3", "try4", "try5", "try6"] as const;
const LINE = 34, MAX = LINE * 4; // transcript: four lines, then the oldest fades out at the top
const wordIn = new Keyframe({ 0: { opacity: 0, transform: [{ translateY: 4 }] }, 100: { opacity: 1, transform: [{ translateY: 0 }], easing: EASE } }).duration(180);

// mockups/currents.html "Holding to speak": the transcript in Lexend 300 26 over the current, which swells with the voice; the status line under it.
// Listening: the words so far, the last one still being heard faded. Thinking: the same words, the status says so.
export function Live({ state, words = "", level }: { state: Exclude<HoldState, "idle">; words?: string; level?: SharedValue<number> }) {
  const th = useTheme();
  const [tall, setTall] = useState(false);
  const [hint] = useState(() => t(HINTS[Math.floor(Date.now() / 1000) % HINTS.length]));
  const list = words.trim().split(/\s+/).filter(Boolean);
  return (
    <View style={s.live}>
      <View style={s.wordsBox}>
        <View style={s.wordsRow} onLayout={(e) => setTall(e.nativeEvent.layout.height > MAX + 1)} accessible accessibilityLiveRegion="polite" accessibilityLabel={words}>
          {list.map((w, k) => (
            <Animated.Text key={`${k}:${w}`} entering={wordIn} style={[s.words, { color: th.ink }, state === "listening" && k === list.length - 1 && { opacity: 0.35 }]}>{w}{k < list.length - 1 ? " " : ""}</Animated.Text>
          ))}
        </View>
        {tall && <View pointerEvents="none" style={[s.wordsFade, { backgroundImage: `linear-gradient(${th.bg}, ${th.bg}00)` }]} />}
      </View>
      <Text testID="listen-status" style={[s.status, { color: th.muted }]}>{t(state === "thinking" ? "thinking" : "listening")}</Text>
      {/* Before the first word: one thing zen understands, a different one each take (commands are otherwise invisible) */}
      {state === "listening" && !list.length && <Text testID="say-hint" style={[s.status, { color: th.muted, opacity: 0.7, marginTop: 6 }]}>{t("sayHint", { x: hint })}</Text>}
      <View pointerEvents="none" style={s.band}>
        <Current mode="wave" kind="plan" seed={7} level={level} />
      </View>
    </View>
  );
}

const biggest = (ms: Move[]) => ms.reduce((a, b) => (Math.abs(b.to - b.from) > Math.abs(a.to - a.from) ? b : a));

// The move the sentence names: a real cause over a knock-on, then the biggest shift.
const headMove = (ms: Move[]) => { const direct = ms.filter((x) => x.cause && x.cause !== t("causeKnock")); return biggest(direct.length ? direct : ms); };

// magic 1b: swiped sideways past 110 it flicks off as the now-card does, and `onDismiss` retires it; short of that it springs back.
function useFlick(onDismiss?: () => void) {
  const x = useSharedValue(0);
  const pan = usePanGesture({
    testID: "brief",
    enabled: !!onDismiss,
    activeOffsetX: [-12, 12],
    failOffsetY: [-10, 10],
    onUpdate: (e) => { "worklet"; x.set(e.translationX); },
    onDeactivate: (e) => {
      "worklet";
      if (Math.abs(e.translationX) <= 110) { x.set(settle(0)); return; }
      x.set(withTiming(Math.sign(e.translationX) * 500, { duration: 180 }, (ok) => { if (ok && onDismiss) scheduleOnRN(onDismiss); }));
    },
  });
  const flick = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { rotate: `${interpolate(x.get(), [-300, 300], [-8, 8]).toFixed(2)}deg` }] }));
  return { pan, flick };
}

// views.html .mvp: moves not yet briefed, slim, under the now card or above the week grid. Tap opens the story; a swipe or screen-reader action dismisses.
// head/sub: another proposal's words in the same pill (a rebalance offer), in place of the moves' own.
export function MovesPill({ moves, now, onOpen, onDismiss, head, sub }: { moves: Move[]; now: number; onOpen: () => void; onDismiss?: () => void; head?: string; sub?: string }) {
  const th = useTheme();
  const { pan, flick } = useFlick(onDismiss);
  if (!moves.length) return null;
  const m = headMove(moves);
  return (
    <GestureDetector gesture={pan}>
    <Animated.View style={flick}>
    <Tap onPress={onOpen} scale={0.98} accessibilityRole="button" accessibilityLabel={t("briefOpen")}
      accessibilityActions={onDismiss ? [{ name: "dismiss", label: t("briefHide") }] : undefined} onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === "dismiss") onDismiss?.(); }}
      style={[s.mvp, { backgroundColor: th.chip }]}>
      <View style={[s.mvDot, { backgroundColor: th.pick }]} />
      {/* two lines: how many, then the biggest move with its title in bold (never " · " run on) */}
      <View style={s.mvTx}>
        <Text numberOfLines={1} style={[s.mvT, { color: th.ink }]}>{head ?? t("briefN", { n: moves.length })}</Text>
        <Text numberOfLines={1} style={[s.mvS, { color: th.muted }]}>{sub ?? bolded(t("briefMove", { title: m.title, when: when(m.to, now) }), { color: th.ink })}</Text>
      </View>
      <View style={[s.mvX, { backgroundColor: th.ink }]}><Text style={[s.mvXT, { color: th.onAccent }]}>{t("briefSee")}</Text></View>
    </Tap>
    </Animated.View>
    </GestureDetector>
  );
}

// mockups "What zen moved": the story sits in an art card (no current), each line the old time struck, the new time, one reason; then keep or undo.
// `onUndo`: where the user made the change (the detail screen), the story can take it back.
// onApply (a rebalance proposal): the two actions are Để nguyên (onKeep) and Áp dụng; nothing moved until Áp dụng.
export function Story({ moves, now, onClose, onUndo, onKeep, onApply }: { moves: Move[]; now: number; onClose: () => void; onUndo?: () => void; onKeep?: () => void; onApply?: () => void }) {
  const th = useTheme();
  const groups = new Map<string, Move[]>();
  const rank = (c?: string) => (!c ? 2 : c === t("causeKnock") ? 1 : 0); // real causes first, then knock-ons, then plain refinements
  for (const m of [...moves].sort((a, b) => rank(a.cause) - rank(b.cause) || a.at - b.at)) groups.set(m.cause ?? "", [...(groups.get(m.cause ?? "") ?? []), m]);
  return (
    <Animated.View entering={fadeIn} style={[s.art, s.story, { backgroundColor: th.well, borderColor: th.dark ? th.artLine : th.line }]}>
      {/* currents-views "What zen moved": the headline, then each cause as the muted sub-line over its rows */}
      {!onApply && <Text style={[s.doneT, s.storyT, { color: th.ink }]}>{t("movedN", { n: moves.length })}</Text>}
      {[...groups].map(([cause, ms]) => (
        <View key={cause} style={{ marginTop: 4 }}>
          {!!cause && <Text style={[s.mt, { marginTop: 0, color: th.muted }]}>{bolded(cause, { color: th.ink })}</Text>}
          {ms.map((m, i) => {
            const r = topReason(m.why?.filter((x) => x.key !== "guess"));
            return (
              <View key={m.id + m.at} style={[s.mv, i > 0 && { borderTopWidth: 1, borderTopColor: th.line }]}>
                <View style={s.mvRow}>
                  <Text numberOfLines={2} style={[s.mvTitle, { color: th.ink }]}>{m.title}</Text>
                  <View style={s.mvWhen}>
                    <Text style={[s.mvFrom, { color: th.muted }]}>{when(m.from, now)}</Text>
                    <Text style={[s.mvTo, { color: th.ink }]}>{when(m.to, now)}</Text>
                  </View>
                </View>
                {r && <Text style={[s.rs, { color: th.muted }]}>{bolded(reasonText(r, true), { color: th.ink })}</Text>}
              </View>
            );
          })}
        </View>
      ))}
      <View style={s.acts}>
        {onApply ? <>
          <Tap onPress={onKeep} accessibilityRole="button" accessibilityLabel={t("rebalKeep")} style={[s.pill, s.half, { backgroundColor: th.pillBg, borderColor: th.pillLine }]}><Icon name="x" size={18} color={th.ink} /><Text numberOfLines={1} style={[s.pillT, { color: th.ink }]}>{t("rebalKeep")}</Text></Tap>
          <Tap onPress={onApply} accessibilityRole="button" accessibilityLabel={t("rebalApply")} style={[s.pill, s.half, { backgroundColor: th.ink, borderColor: "transparent" }]}><Icon name="check" size={18} color={th.onAccent} /><Text numberOfLines={1} style={[s.pillT, { color: th.onAccent }]}>{t("rebalApply")}</Text></Tap>
        </> : <>
          <Tap onPress={onClose} accessibilityRole="button" accessibilityLabel={t("briefClose")} style={[s.pill, s.half, { backgroundColor: th.ink, borderColor: "transparent" }]}><Text numberOfLines={1} style={[s.pillT, { color: th.onAccent }]}>{t("briefClose")}</Text></Tap>
          {onUndo && <Tap onPress={onUndo} accessibilityRole="button" accessibilityLabel={t("undo")} style={[s.pill, s.half, { backgroundColor: th.pillBg, borderColor: th.pillLine }]}><Icon name="undo" size={18} color={th.ink} /><Text numberOfLines={1} style={[s.pillT, { color: th.ink }]}>{t("undo")}</Text></Tap>}
        </>}
      </View>
    </Animated.View>
  );
}

// mockups "All done": the day's last task ticked, the Swallow lifts once in the card; the done rows sit below it in the day list.
export function AllDone({ title, sub }: { title: string; sub: string }) {
  const th = useTheme();
  return (
    <View style={[s.art, s.center, { backgroundColor: th.well, borderColor: th.dark ? th.artLine : th.line }]}>
      <Mark kind="swallow" size={92} />
      <Text style={[s.doneT, { color: th.ink }]}>{title}</Text>
      <Text style={[s.mt, s.centerT, { color: th.muted }]}>{sub}</Text>
    </View>
  );
}

// mockups "Sunday": the week's card, the same art card as the now card; leads to the rhythm page.
export function Weekly({ title, sub, onPress }: { title: string; sub: string; onPress: () => void }) {
  const th = useTheme();
  return (
    <Tap onPress={onPress} scale={0.98} accessibilityRole="button" accessibilityLabel={title} style={[s.art, { backgroundColor: th.well, borderColor: th.dark ? th.artLine : th.line }]}>
      <Current mode="now" kind="lecture" seed={8} />
      <Text style={[s.kind, { color: th.muted }]}>{t("sundayLab")}</Text>
      <Text style={[s.t, { color: th.ink }]} numberOfLines={3}>{title}</Text>
      <View style={s.foot}>
        <Text style={[s.kind, { color: th.muted, flexShrink: 1 }]} numberOfLines={1}>{sub}</Text>
        <View style={[s.pill, s.pillIcon, { backgroundColor: th.ink, borderColor: "transparent" }]}><Icon name="chev" size={20} color={th.onAccent} /></View>
      </View>
    </Tap>
  );
}

// magic 4: real solver steps above the dock, newest last; older ones muted with a check.
// calm.html "Weekly, noticed": the same task done on one weekday three weeks running; yes makes it a weekly repeat.
export function SeriesAsk({ title, sub, yes, onYes, onNo }: { title: string; sub: string; yes: string; onYes: () => void; onNo: () => void }) {
  const th = useTheme();
  // calm.html .find: a hairline card, the question, then two pills; the yes is the ink-filled one
  return (
    <View style={[s.find, { borderColor: th.line }]}>
      <Text style={[s.findC, { color: th.ink }]}>{title}</Text>
      <Text style={[s.findC2, { color: th.muted }]}>{sub}</Text>
      <View style={s.findActs}>
        <Tap onPress={onNo} scale={0.96} accessibilityRole="button" accessibilityLabel={t("seriesNo")} style={[s.findA, { borderColor: th.line }]}><Icon name="x" size={16} color={th.ink} /><Text style={[s.findAT, { color: th.ink }]} numberOfLines={1}>{t("seriesNo")}</Text></Tap>
        <Tap onPress={onYes} scale={0.96} accessibilityRole="button" accessibilityLabel={yes} style={[s.findA, { backgroundColor: th.ink, borderColor: th.ink }]}><Icon name="sync" size={16} color={th.onAccent} /><Text style={[s.findAT, { color: th.onAccent, fontFamily: ff("600") }]} numberOfLines={1}>{yes}</Text></Tap>
      </View>
    </View>
  );
}

// mockups/currents-capture.html .steps: the lines of the thinking out loud, the done ones muted with a check, the running one in the wake.
export function Steps({ lines }: { lines: string[] }) {
  const th = useTheme();
  return (
    <View style={s.steps} pointerEvents="none">
      {lines.map((l, i) => {
        const now = i === lines.length - 1;
        return (
          <Animated.View key={i} entering={FadeInDown.duration(220).easing(EASE)} style={s.st}>
            {now ? <Mark kind="wake" size={22} /> : th.dark ? <View style={{ shadowColor: th.ok, shadowOpacity: 1, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } }}><Icon name="check" size={16} color={th.ok} /></View> : <Icon name="check" size={16} color={th.ok} />}
            {/* a long title wraps inside the 24 px gutters, as in magic.html: an RN Text in a row does not shrink by itself */}
            <Text style={{ flexShrink: 1, color: now ? th.ink : th.muted, fontSize: 15, lineHeight: 20, fontFamily: ff(now ? "600" : "400") }}>{l}</Text>
          </Animated.View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  // mockups .art.now: 262 high, 34 radius, a 1 px inset hairline, padding 22 / 22 / 20; the current fills it behind
  art: { marginTop: 18, height: 262, borderRadius: 34, overflow: "hidden", borderWidth: 1, paddingTop: 22, paddingHorizontal: 22, paddingBottom: 20 },
  story: { height: undefined, paddingTop: 20, paddingBottom: 18 }, // .art with padding 20 22 18, no current: it grows with its rows
  storyT: { textAlign: "left" },
  center: { alignItems: "center", justifyContent: "center", gap: 12 }, // allDone: the Swallow, title and line, centred
  centerT: { textAlign: "center" },
  doneT: { fontFamily: fd("300"), fontSize: 26, lineHeight: 31, letterSpacing: track(26), textAlign: "center" },
  t: { fontFamily: fd("300"), fontSize: 28, lineHeight: 34, letterSpacing: track(28) }, // .t: Lexend 300, 28, 1.2
  mt: { marginTop: 6, flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 15, fontFamily: ff("400") }, // .mt: 15 muted, the kind dot beside
  kind: { fontSize: 15, lineHeight: 20, fontFamily: ff("400") },
  kcWrap: { flexShrink: 1 },
  kc: { flexDirection: "row", alignItems: "center", gap: 6 },
  kDot: { width: 7, height: 7, borderRadius: 3.5 },
  kcT: { maxWidth: 150, fontSize: 15, fontFamily: ff("400") },
  foot: { marginTop: "auto", flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }, // .foot: the minutes, then the pills
  bigRow: { flexDirection: "row", alignItems: "baseline", flexShrink: 0 }, // "phút" sits on the big figure's baseline, as .big small
  big: { fontFamily: fd("200"), fontSize: 34, lineHeight: 44, letterSpacing: track(34), fontVariant: ["tabular-nums"] }, // .big: Lexend 200, 34
  small: { marginLeft: 4, fontSize: 17, fontFamily: ff("400") }, // .big small: 17, regular, muted
  acts: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1, minWidth: 0 },
  pill: { height: 52, borderRadius: 99, borderWidth: 1, paddingHorizontal: 20, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, flexShrink: 1, minWidth: 0 }, // .pill
  pillIcon: { width: 52, paddingHorizontal: 0, flexShrink: 0 }, // .pill.icon-only
  pillT: { fontSize: 16, lineHeight: 20, fontFamily: ff("500") },
  half: { flex: 1 }, // the moves pair: two pills share the row
  marks: { marginTop: 12, minHeight: 22, flexDirection: "row", alignItems: "center", gap: 4 },
  mark: { flex: 1, maxWidth: 6, height: 10, borderRadius: 2 },
  markNow: { height: 16 },
  dotSoon: { width: 7, height: 7, borderRadius: 4, borderWidth: 1.5 },
  soonT: { marginLeft: 6, fontSize: 15, lineHeight: 22, fontFamily: ff("400") },
  rise: { flexDirection: "row", overflow: "hidden", marginVertical: -5 }, // pulls the taller line back to the old footprint
  // allowed: the moves story and the rebalance pair
  mv: { paddingVertical: 14 }, // .mv: 14 0; a hairline between rows
  mvRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 },
  mvTitle: { flex: 1, minWidth: 0, fontSize: 17, lineHeight: 23, fontFamily: ff("500") },
  mvWhen: { flexDirection: "row", alignItems: "center", flexShrink: 0 },
  mvFrom: { marginRight: 6, fontSize: 15, fontFamily: ff("400"), fontVariant: ["tabular-nums"], textDecorationLine: "line-through" },
  mvTo: { fontSize: 15, fontFamily: ff("500"), fontVariant: ["tabular-nums"] },
  rs: { marginTop: 3, fontSize: 15, lineHeight: 21, fontFamily: ff("400") }, // .why: 15 regular, muted
  find: { borderRadius: 22, borderWidth: 1, paddingVertical: 16, paddingHorizontal: 18, marginTop: 16 }, // calm.html .find
  findC: { fontSize: 17, lineHeight: 23, fontFamily: ff("500") },
  findC2: { marginTop: 6, fontSize: 15, lineHeight: 21, fontFamily: ff("400") },
  findActs: { flexDirection: "row", gap: 8, marginTop: 14 },
  findA: { height: 40, paddingHorizontal: 16, borderRadius: 99, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  findAT: { fontSize: 15, fontFamily: ff("500") },
  live: { position: "relative", marginTop: 40, minHeight: 480 }, // .listen: the transcript, then the band 250 below the top
  words: { fontSize: 26, lineHeight: LINE, fontFamily: fd("300"), letterSpacing: -0.39 }, // transcript: Lexend 300 26, 1.3, -.015em
  wordsBox: { maxHeight: MAX, overflow: "hidden", justifyContent: "flex-end" },
  wordsRow: { flexDirection: "row", flexWrap: "wrap" },
  wordsFade: { position: "absolute", left: 0, right: 0, top: 0, height: 32 },
  status: { marginTop: 16, fontSize: 15, lineHeight: 20, fontFamily: ff("400") },
  band: { position: "absolute", left: -24, right: -24, top: 250, height: 230 }, // full width of the screen, under the words
  mvp: { marginTop: 14, minHeight: 60, paddingVertical: 10, paddingLeft: 16, paddingRight: 10, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 10 }, // .mvp: two lines
  mvDot: { width: 8, height: 8, borderRadius: 99 },
  mvTx: { flex: 1, minWidth: 0 },
  mvT: { fontSize: 17, fontFamily: ff("500") },
  mvS: { marginTop: 2, fontSize: 16, fontFamily: ff("500") },
  mvX: { height: 36, paddingHorizontal: 12, borderRadius: 99, alignItems: "center", justifyContent: "center" },
  mvXT: { fontSize: 16, fontFamily: ff("500") },
  st: { flexDirection: "row", alignItems: "center", gap: 10 },
  steps: { position: "absolute", left: 24, right: 24, bottom: 150, gap: 10, zIndex: 7 }, // .steps
});
