import { memo, useEffect, useMemo } from "react";
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Circle, G, Path } from "react-native-svg";
import { EASE } from "@/zen/components/tap";
import { useTheme } from "@/zen/lib/theme";

// The six animal marks of mockups/currents.js (MARKS), each in a 100 box. The Z serpent is the logo; the other five are app states:
// coil = loading, wake = thinking, swallow = all done, surface = empty, flock = offline or failed. Koi orange is the one warm thing.
// Night swaps ink for night light and lays a soft halo under the strokes (the mockup's blur filter). Reduce Motion holds every mark still.
export type Animal = "serpent" | "swallow" | "wake" | "surface" | "flock" | "coil";
const INK = "#13213a", NIGHT_INK = "#d6e4ff", KOI = "#ff8a5c";
const OUT = EASE, IO = Easing.inOut(Easing.ease);
const AG = Animated.createAnimatedComponent(G), AP = Animated.createAnimatedComponent(Path), AC = Animated.createAnimatedComponent(Circle);

const rng = (seed: number) => { let s = seed * 9301 + 49297; return () => (s = (s * 9301 + 49297) % 233280) / 233280; };
// The murmuration: a gull's V of 46 specks, the short wing left and the long one sweeping up, thicker near the body.
const FLOCK = (() => {
  const r = rng(4), out: { x: number; y: number; r: number; dx: number; dy: number; ph: number }[] = [];
  for (let i = 0; i < 46; i++) {
    const u = r(), left = u < 0.34, t = left ? u / 0.34 : (u - 0.34) / 0.66;
    const x = left ? 12 + t * 26 : 38 + t * 52, y = left ? 40 + t * 20 : 60 - t * 38, j = 3 + 6 * (left ? 1 - t : t);
    const cx = x + (r() - 0.5) * j, cy = y + (r() - 0.5) * j, rad = 1.2 + r() * 2.4 * (left ? 0.6 + t * 0.4 : 1 - t * 0.5);
    out.push({ x: cx, y: cy, r: rad, dx: (r() - 0.5) * 5, dy: (r() - 0.5) * 5, ph: r() });
  }
  return out;
})();
const COIL = (() => {
  let d = "";
  for (let i = 0; i <= 120; i++) { const a = (i / 120) * Math.PI * 4.2, r = 6 + (i / 120) * 32; d += `${i ? "L" : "M"}${(50 + r * Math.cos(a)).toFixed(1)} ${(50 + r * Math.sin(a)).toFixed(1)} `; }
  const a = Math.PI * 4.2;
  return { d, hx: 50 + 38 * Math.cos(a), hy: 50 + 38 * Math.sin(a) };
})();
const SERPENT = "M26 30 C 46 25, 68 25, 73 31 C 79 39, 31 59, 27 68 C 24 76, 52 77, 80 71";

// one looping 0..1 clock per mark; `rev` runs it back and forth (CSS alternate / ease-in-out keyframes 0,50,100)
type Ez = NonNullable<NonNullable<Parameters<typeof withTiming>[1]>["easing"]>;
function useLoop(on: boolean, ms: number, easing: Ez = Easing.linear, rev = false, delay = 0) {
  const v = useSharedValue(0);
  useEffect(() => {
    if (!on) { v.set(0); return; }
    v.set(withDelay(delay, withRepeat(withTiming(1, { duration: ms, easing }), -1, rev)));
  }, [on, ms, easing, rev, delay, v]);
  return v;
}
// rotate/scale about a point, as arrays: Reanimated parses string transforms as CSS (see Logo in art.tsx)
const about = (x: number, y: number, t: object[]) => { "worklet"; return [{ translateX: x }, { translateY: y }, ...t, { translateX: -x }, { translateY: -y }]; };

function Speck({ p, t, c }: { p: (typeof FLOCK)[number]; t: SharedValue<number>; c: string }) {
  const props = useAnimatedProps(() => { const k = (t.get() + p.ph) % 1, e = k < 0.5 ? k * 2 : 2 - k * 2; return { cx: p.x + p.dx * e, cy: p.y + p.dy * e }; });
  return <AC animatedProps={props} r={p.r} fill={c} />;
}
function Ripple({ d, w, o, t }: { d: string; w: number; o: number; t: SharedValue<number> }) {
  // wake: 0% opacity 0 scale .7, 30% opacity 1, 100% opacity 0 scale 1.15, about the koi at (74, 40)
  const props = useAnimatedProps(() => { const k = t.get(); return { opacity: o * (k < 0.3 ? k / 0.3 : 1 - (k - 0.3) / 0.7), transform: about(74, 40, [{ scale: 0.7 + 0.45 * k }]) }; });
  return <AP animatedProps={props} d={d} strokeWidth={w} strokeLinecap="round" fill="none" />;
}

function MarkImpl({ kind, size = 64, color, mono, still, draw }: { kind: Animal; size?: number; color?: string; mono?: boolean; still?: boolean; draw?: boolean }) {
  const th = useTheme(), reduce = useReducedMotion(), on = !still && !reduce;
  const c = color ?? (th.dark ? NIGHT_INK : INK), k = mono ? c : KOI, glow = th.dark;
  const flap = useLoop(on && kind === "swallow", 3200, IO, true);
  const w1 = useLoop(on && kind === "wake", 3600, OUT), w2 = useLoop(on && kind === "wake", 3600, OUT, false, 400), w3 = useLoop(on && kind === "wake", 3600, OUT, false, 800);
  const rise = useLoop(on && kind === "surface", 2500, IO, true);
  const drift = useLoop(on && kind === "flock", 4000, Easing.linear);
  const turn = useLoop(on && kind === "coil", 40000);
  const dr = useLoop(on && !!draw && kind === "serpent", 6000, OUT);
  const flapP = useAnimatedProps(() => ({ transform: about(50, 62, [{ translateY: 2 * flap.get() }, { scaleY: 1 - 0.14 * flap.get() }]) }));
  const riseP = useAnimatedProps(() => ({ transform: [{ translateY: 6 - 8 * rise.get() }] }));
  const turnP = useAnimatedProps(() => ({ transform: about(50, 50, [{ rotate: `${(turn.get() * 360).toFixed(2)}deg` }]) }));
  // serpent draw: 0% offset 260, 35–85% drawn, 100% wiped forward to -260
  const drawP = useAnimatedProps(() => { const k2 = dr.get(); return { strokeDashoffset: !draw ? 0 : k2 < 0.35 ? 260 * (1 - k2 / 0.35) : k2 < 0.85 ? 0 : -260 * ((k2 - 0.85) / 0.15) }; });
  const body = useMemo(() => {
    const halo = glow ? { opacity: 0.35 } : null;
    // each body is drawn twice at night: a wide faint halo under the stroke
    const lay = (fn: (w: number, o: number) => React.ReactNode) => <>{halo && fn(5, halo.opacity)}{fn(0, 1)}</>;
    switch (kind) {
      case "serpent": return <>
        {halo && <Path d={SERPENT} stroke={c} strokeWidth={13} strokeLinecap="round" fill="none" opacity={0.18} />}
        <AP animatedProps={drawP} d={SERPENT} stroke={c} strokeWidth={7.5} strokeLinecap="round" fill="none" strokeDasharray={draw ? [260, 260] : undefined} />
        <Circle cx={24} cy={30.5} r={7.5} fill={k} />
      </>;
      case "swallow": return <>
        <AG animatedProps={flapP}>{lay((w, o) => <G opacity={o}>
          <Path d="M12 38 C 24 36, 34 46, 42 62" stroke={c} strokeWidth={7 + w} strokeLinecap="round" fill="none" />
          <Path d="M42 62 C 52 40, 68 26, 89 19" stroke={c} strokeWidth={7 + w} strokeLinecap="round" fill="none" />
        </G>)}</AG>
        <Circle cx={42} cy={61} r={7} fill={k} />
      </>;
      case "wake": return <>
        <G stroke={c}>
          <Ripple d="M14 40 q 7 -6 14 0 t 14 0 t 14 0" w={5} o={1} t={w1} />
          <Ripple d="M24 56 q 7 -6 14 0 t 14 0" w={3.6} o={0.7} t={w2} />
          <Ripple d="M34 70 q 6 -5 12 0" w={2.6} o={0.45} t={w3} />
        </G>
        <Circle cx={74} cy={40} r={9} fill={k} />
      </>;
      case "surface": return <>
        {lay((w, o) => <Path d="M12 64 H 30 M70 64 H 88" stroke={c} strokeWidth={4 + w} strokeLinecap="round" opacity={o} />)}
        <AP animatedProps={riseP} d="M28 70 C 34 34, 66 34, 72 70" stroke={k} strokeWidth={10} strokeLinecap="round" fill="none" />
      </>;
      case "flock": return <>
        <G>{FLOCK.map((p, i) => <Speck key={i} p={p} t={drift} c={c} />)}</G>
        <Circle cx={38} cy={60} r={5.5} fill={k} />
      </>;
      case "coil": return <AG animatedProps={turnP}>
        {lay((w, o) => <Path d={COIL.d} stroke={c} strokeWidth={6 + w} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={o} />)}
        <Circle cx={COIL.hx} cy={COIL.hy} r={7} fill={k} />
      </AG>;
    }
  }, [kind, c, k, glow, draw, drawP, flapP, riseP, turnP, w1, w2, w3, drift]);
  return <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityRole="image" accessibilityLabel="zen">{body}</Svg>;
}
export const Mark = memo(MarkImpl);
