import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import Animated, { FadeIn, FadeOut, useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming, ZoomIn, ZoomOut } from "react-native-reanimated";
import Svg, { Circle, Defs, Line, RadialGradient, Stop } from "react-native-svg";
import { EASE } from "@/components/tap";
import { Icon } from "@/components/art";
import { Mark } from "@/components/animals";
import { t } from "@/lib/i18n";
import { useTheme, font, ff, motion } from "@/lib/theme";

export type HoldState = "idle" | "listening" | "thinking";
/** Where the thumb is while held: on the mic (""), or on one of the three satellites (capture.html). */
export type Aside = "" | "photo" | "pdf" | "type";

const BTN = 78, C = BTN / 2; // .mic 78pt; C is its centre inside the box
const HALO = BTN + 16; // the press target: the mic and its 8pt ring
// currents.html .hold: 58pt satellites, centres 80px either side of the mic and 85px above it; PDF straight up at the same ~117px reach.
export const SAT = 58, SAT_DX = 80, SAT_DY = 85, SAT_UP = 117;
const SNAP = 48; // a thumb within this of a satellite's centre picks it
const FINGER = 38, REACH = 200; // capture.html .finger; the trail canvas spans this far from the mic
const ALine = Animated.createAnimatedComponent(Line);
// Night mic glyph (currents.css .night .mic colour): no theme token, so it is named here.
const NIGHT_GLYPH = "#cfe0ff";

export function Hold({ state, onStart, onEnd, onAside, pinned = "", idle = "hold" }: {
  state: HoldState; onStart: () => void; onEnd: (a: Aside) => void; onAside: (a: Aside) => void;
  /** Keeps the fan open with this satellite lit after release (the photo dropdown). */
  pinned?: Aside; idle?: "hold" | "holdRule";
}) {
  const th = useTheme();
  const [down, setDown] = useState(false);
  const [aside, setAside] = useState<Aside>("");
  const at = useRef({ x: 0, y: 0, a: "" as Aside });
  const lit = aside || pinned;
  const held = state === "listening"; // .mic.on: the thumb is down and the mic is listening
  const live = useSharedValue(1);
  useEffect(() => { live.set(withTiming(lit ? 0.9 : held ? 1.06 : 1)); }, [held, lit, live]);
  const scale = useAnimatedStyle(() => ({ transform: [{ scale: live.get() }] }));

  // capture.html .finger and .trail: the thumb and a dashed pull line from the mic, once it leaves the button.
  const fx = useSharedValue(0), fy = useSharedValue(0);
  const away = (x: number, y: number) => { "worklet"; return Math.hypot(x, y) > BTN / 2; };
  const fingerSt = useAnimatedStyle(() => ({ opacity: away(fx.get(), fy.get()) ? 1 : 0, transform: [{ translateX: fx.get() }, { translateY: fy.get() }] }));
  const trailProps = useAnimatedProps(() => ({ x2: REACH + fx.get(), y2: REACH + fy.get(), strokeOpacity: away(fx.get(), fy.get()) ? 1 : 0 }));

  const move = (e: GestureResponderEvent) => {
    const dx = e.nativeEvent.pageX - at.current.x, dy = e.nativeEvent.pageY - at.current.y;
    fx.set(dx); fy.set(dy);
    const near = (sx: number, sy: number) => Math.hypot(dx - sx, dy + sy) < SNAP;
    const a: Aside = near(-SAT_DX, SAT_DY) ? "photo" : near(0, SAT_UP) ? "pdf" : near(SAT_DX, SAT_DY) ? "type" : "";
    if (a === at.current.a) return;
    at.current.a = a;
    setAside(a);
    Haptics.selectionAsync().catch(() => {});
    onAside(a);
  };
  const release = () => { fx.set(0); fy.set(0); const a = at.current.a; at.current.a = ""; setDown(false); setAside(""); onEnd(a); };

  const label = lit === "photo" ? t(pinned ? "photoFrom" : "dropPhoto") : lit === "pdf" ? t("dropPdf") : lit === "type" ? t("dropType") : t(state === "idle" ? idle : state);
  const SATS = { photo: { icon: "image", name: "satPhoto", x: -SAT_DX, y: SAT_DY }, pdf: { icon: "pdf", name: "satPdf", x: 0, y: SAT_UP }, type: { icon: "type", name: "satType", x: SAT_DX, y: SAT_DY } } as const;
  const sat = (a: Exclude<Aside, "">) => {
    const { icon, name, x, y } = SATS[a];
    const on = lit === a;
    return (
      <Animated.View key={a} entering={FadeIn.duration(motion.fast)} exiting={FadeOut.duration(motion.fast)} pointerEvents="none"
        style={[s.sat, { left: C + x - SAT / 2, top: C - y - SAT / 2 }, th.dark ? null : { boxShadow: "0 12px 24px -14px rgba(0,0,0,0.35)" },
          on ? { backgroundColor: th.ink, borderColor: "transparent", transform: [{ scale: 1.18 }], ...(th.dark ? { boxShadow: "0 0 22px rgba(79,141,255,0.55)" } : {}) }
            : th.dark ? { backgroundColor: th.well, borderColor: th.pillLine } : { backgroundColor: th.bg, borderColor: th.line }]}>
        <Icon name={icon} size={24} w={1.8} color={on ? th.onAccent : th.ink} />
        <Text style={[s.satLabel, { color: on ? th.ink : th.muted }]} numberOfLines={1}>{t(name)}</Text>
      </Animated.View>
    );
  };

  // .mic box-shadows (currents.css), first shadow on top: light = bg ring + lift, held adds a line and a 22px tint; night = glow ring, held brighter.
  // .mic.dim (aside picked): night keeps only a 1px ring, no glow; light keeps its resting rings.
  const heldOn = held && !lit;
  const ring = th.dark
    ? lit ? `0 0 0 1px #26324a, 0 0 0 9px ${th.bg}` : heldOn ? `0 0 0 1.5px #5d93ff, 0 0 40px rgba(79,141,255,.7), 0 0 0 9px ${th.bg}` : `0 0 0 1.5px #3a6ee0, 0 0 26px rgba(79,141,255,.45), 0 0 0 9px ${th.bg}`
    : heldOn ? `0 0 0 8px ${th.bg}, 0 0 0 9px ${th.line}, 0 0 0 22px rgba(19,33,58,.06)` : `0 0 0 8px ${th.bg}, 0 18px 30px -16px rgba(0,0,0,.4)`;
  const glyph = th.dark ? NIGHT_GLYPH : th.onAccent;
  const night = th.dark && !lit;

  return (
    <View style={s.wrap} pointerEvents="box-none">
      <View style={s.mic}>
        {pinned && !down ? <>{sat("photo")}{sat("pdf")}{sat("type")}</> : null}
        <View
          style={s.hit}
          onStartShouldSetResponder={() => state !== "thinking" && !pinned}
          onResponderTerminationRequest={() => false} // a list scroll must not steal the hold
          onResponderGrant={(e) => {
            at.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, a: "" };
            setDown(true);
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            onStart();
          }}
          onResponderMove={move}
          onResponderRelease={release}
          onResponderTerminate={release}
          accessible
          accessibilityRole="button"
          accessibilityLabel={t(idle)}
          // No drag for screen readers: the three other ways are named actions on the same button.
          accessibilityActions={[{ name: "photo", label: t("satPhoto") }, { name: "pdf", label: t("satPdf") }, { name: "type", label: t("satType") }]}
          onAccessibilityAction={(e) => onEnd(e.nativeEvent.actionName as Aside)}
        >
          <Animated.View style={[s.btn, scale, { backgroundColor: night ? "#050913" : lit ? th.chip : th.ink, boxShadow: ring }]}>
            {night && <Svg pointerEvents="none" width={BTN} height={BTN} style={StyleSheet.absoluteFill}>
              {/* .night .mic: radial-gradient(circle at 50% 40%, #16264a, #050913) */}
              <Defs><RadialGradient id="holdNight" cx="0.5" cy="0.4" r="0.78"><Stop offset="0" stopColor="#16264a" /><Stop offset="1" stopColor="#050913" /></RadialGradient></Defs>
              <Circle cx={C} cy={C} r={C} fill="url(#holdNight)" />
            </Svg>}
            {state === "thinking"
              ? <Animated.View key="wake" entering={ZoomIn.duration(180).easing(EASE)} exiting={ZoomOut.duration(120)}><Mark kind="wake" size={40} color={glyph} /></Animated.View>
              : <Animated.View key="mic" entering={ZoomIn.duration(180).easing(EASE)} exiting={ZoomOut.duration(120)}><Icon name="mic" size={28} color={lit ? th.muted : glyph} /></Animated.View>}
          </Animated.View>
        </View>
        {down && state !== "thinking" && <>
          <Svg pointerEvents="none" width={REACH * 2} height={REACH * 2} style={s.trail}>
            <ALine x1={REACH} y1={REACH} animatedProps={trailProps} stroke={th.muted} strokeWidth={1.5} strokeDasharray="3 5" strokeLinecap="round" />
          </Svg>
          {sat("photo")}{sat("pdf")}{sat("type")}
          <Animated.View pointerEvents="none" style={[s.finger, fingerSt]} />
        </>}
      </View>
      <Animated.Text key={label} entering={FadeIn.duration(motion.fast)} style={[s.label, { color: th.muted }]} maxFontSizeMultiplier={1.3}>{label}</Animated.Text>
    </View>
  );
}

const s = StyleSheet.create({
  // .hold: bottom 30, column, gap 8. The mic box is its 78pt button; the rings are shadows, so nothing else takes room.
  wrap: { alignItems: "center", paddingBottom: 30, gap: 8 },
  mic: { width: BTN, height: BTN },
  hit: { position: "absolute", left: C - HALO / 2, top: C - HALO / 2, width: HALO, height: HALO, alignItems: "center", justifyContent: "center" },
  btn: { width: BTN, height: BTN, borderRadius: BTN / 2, alignItems: "center", justifyContent: "center", overflow: "visible" },
  label: { fontSize: font.label, lineHeight: 20, fontFamily: ff("500") }, // fixed so the mic centre sits 97px up (capture.tsx MIC_Y); Dynamic Type capped at 1.3x for the same reason
  // .o in currents.css: 58pt round, 1pt line
  sat: { position: "absolute", width: SAT, height: SAT, borderRadius: SAT / 2, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  trail: { position: "absolute", left: C - REACH, top: C - REACH },
  finger: { position: "absolute", left: C - FINGER / 2, top: C - FINGER / 2, width: FINGER, height: FINGER, borderRadius: FINGER / 2, backgroundColor: "rgba(127,127,127,0.18)", borderWidth: 1.5, borderColor: "rgba(127,127,127,0.4)" },
  satLabel: { position: "absolute", top: SAT + 6, left: (SAT - 80) / 2, width: 80, textAlign: "center", fontSize: 13, fontFamily: ff("600") },
});
