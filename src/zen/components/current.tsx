import { memo, useEffect, useMemo, useState } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { BlendMode, Canvas, createPicture, PaintStyle, Picture, Skia, TileMode, vec, type SkCanvas } from "@shopify/react-native-skia";
import { useDerivedValue, useFrameCallback, useReducedMotion, useSharedValue, type SharedValue } from "react-native-reanimated";
import { covered, scrolling } from "@/zen/components/art";
import { HUE, useTheme, type TypeName } from "@/zen/lib/theme";

// The current (mockups/currents.js art/paint): a seeded set of lines along one slow river behind an art surface.
// Ink water marbles the lines in the task's hue with a few ink threads; Night current adds bioluminescent dots that flow
// downstream, blended additively. `drop` is the koi at now; `scrim` washes the surface back over the text.
// One frame callback per mounted current at ~30 fps; it holds while a list scrolls or something frosted covers it, and Reduce Motion paints once.
export type CurrentMode = "now" | "tile" | "wave" | "wall" | "band" | "toast" | "head" | "stat";
// ph: the river's phase, fixed where the mockup's shape matters (the now card's crest sits between the title and the buttons);
// otherwise the seed sets it. The seed always varies the lines themselves.
type Cfg = { mid: number; amp: number; lines: number; spread: number; lit: number; drop?: boolean; scrim?: boolean | "side"; voice?: boolean; ph?: number };
const CFG: Record<CurrentMode, Cfg> = {
  now: { mid: 0.72, amp: 0.16, lines: 120, spread: 0.15, lit: 0.75, drop: true, scrim: true, ph: 3 }, // currents.html: data-seed="3"
  tile: { mid: 0.72, amp: 0.2, lines: 50, spread: 0.22, lit: 0.75, scrim: true },
  wave: { mid: 0.5, amp: 0.18, lines: 170, spread: 0.16, lit: 0.5, voice: true },
  wall: { mid: 0.5, amp: 0.22, lines: 170, spread: 0.22, lit: 0.5, drop: true },
  band: { mid: 0.5, amp: 0.25, lines: 80, spread: 0.26, lit: 0.6 },
  toast: { mid: 0.55, amp: 0.22, lines: 60, spread: 0.28, lit: 0.8 },
  head: { mid: 0.6, amp: 0.14, lines: 110, spread: 0.16, lit: 0.7, scrim: true },
  stat: { mid: 0.84, amp: 0.1, lines: 90, spread: 0.14, lit: 0.7, scrim: "side" }, // a number card: the current keeps to the bottom right, the number sits on a clean left
};
const INK = "#13213a", KOI = "#ff8a5c";
type Dot = { u: number; sp: number; rad: number; a: number; white: boolean };
type Line = { o: number; ph: number; wob: number; fr: number; core: number; inkLine: boolean; a: number; lw: number; dots: Dot[] };

const rng = (seed: number) => { let s = seed * 9301 + 49297; return () => (s = (s * 9301 + 49297) % 233280) / 233280; };
const gauss = (r: () => number) => (r() + r() + r() + r() - 2) / 2;
function linesOf(night: boolean, seed: number, cfg: Cfg, h: number): Line[] {
  const r = rng(seed), spread = h * cfg.spread, out: Line[] = [];
  for (let i = 0; i < cfg.lines; i++) {
    const o = gauss(r) * spread, core = Math.exp(-(o * o) / (2 * (spread * 0.45) ** 2));
    const L: Line = { o, ph: r() * 6.28, wob: 2 + r() * 8, fr: 0.01 + r() * 0.03, core, inkLine: r() < 0.12, a: 0.05 + 0.22 * core * r(), lw: 0.5 + 1.4 * core * r(), dots: [] };
    if (night) {
      const n = Math.floor((5 + 26 * core) * cfg.lit);
      for (let j = 0; j < n; j++) L.dots.push({ u: r(), sp: 0.015 + r() * 0.03, rad: 0.4 + r() * 1.4 * (0.4 + core), a: (0.2 + 0.5 * r() * core) * cfg.lit, white: r() < 0.06 });
    }
    out.push(L);
  }
  return out;
}

function paint(canvas: SkCanvas, w: number, h: number, t: number, night: boolean, hue: string, seed: number, cfg: Cfg, lines: Line[], level: number) {
  "worklet";
  const amp = cfg.amp * (cfg.voice ? (level >= 0 ? 1 + 0.35 * level : 1 + 0.35 * Math.sin(t * 2.1) * Math.sin(t * 0.7)) : 1);
  const ph = cfg.ph ?? seed;
  // the river sways about its mockup shape (bounded), where the mockup's unbounded t * 0.12 walks every strip off its place within a minute
  const sway = 0.6 * Math.sin(t * 0.2);
  const base = (x: number) => h * (cfg.mid + amp * Math.sin((x / w) * Math.PI * 1.15 + ph + sway) + 0.08 * Math.sin((x / w) * Math.PI * 3.1 + ph * 2 - t * 0.2));
  const yAt = (L: Line, x: number) => base(x) + L.o * (1 + 0.5 * Math.sin(x * 0.012 + L.ph + t * 0.25)) + L.wob * Math.sin(x * L.fr + L.ph + t * 0.6);
  const hueC = Skia.Color(hue), inkC = Skia.Color(INK), white = Skia.Color("#dff0ff");
  const stroke = Skia.Paint(); stroke.setStyle(PaintStyle.Stroke); stroke.setAntiAlias(true);
  const fill = Skia.Paint(); fill.setAntiAlias(true);
  if (night) { stroke.setBlendMode(BlendMode.Plus); fill.setBlendMode(BlendMode.Plus); }
  const pb = Skia.PathBuilder.Make();
  for (const L of lines) {
    for (let x = -12; x <= w + 12; x += 4) { const y = yAt(L, x); if (x < -11) pb.moveTo(x, y); else pb.lineTo(x, y); }
    const p = pb.detach();
    if (!night) { stroke.setColor(L.inkLine ? inkC : hueC); stroke.setAlphaf(L.a); stroke.setStrokeWidth(L.lw); canvas.drawPath(p, stroke); continue; }
    stroke.setColor(hueC); stroke.setAlphaf(0.04 + 0.07 * L.core); stroke.setStrokeWidth(0.6); canvas.drawPath(p, stroke);
    for (const d of L.dots) {
      const x = (((d.u + t * d.sp) % 1.2) - 0.1) * w, y = yAt(L, x);
      fill.setColor(d.white ? white : hueC);
      fill.setAlphaf(d.a * 0.14); canvas.drawCircle(x, y, d.rad * 3.2, fill);
      fill.setAlphaf(d.a); canvas.drawCircle(x, y, d.rad, fill);
    }
  }
  if (cfg.drop) {
    const x = w * 0.8, y = base(x), f = Skia.Paint(), s = Skia.Paint(); f.setAntiAlias(true); s.setAntiAlias(true); s.setStyle(PaintStyle.Stroke);
    if (!night) {
      // the ink drop: a tilted ellipse and one ring that breathes
      canvas.save(); canvas.translate(x, y); canvas.rotate(-17.2, 0, 0);
      f.setColor(inkC); canvas.drawOval(Skia.XYWHRect(-8, -6.5, 16, 13), f);
      const rx = 14 + 3 * Math.sin(t * 1.3), ry = 11 + 2 * Math.sin(t * 1.3);
      s.setColor(inkC); s.setAlphaf(0.22); s.setStrokeWidth(1); canvas.drawOval(Skia.XYWHRect(-rx, -ry, rx * 2, ry * 2), s);
      canvas.restore();
    } else {
      f.setColor(Skia.Color(KOI)); f.setAlphaf(0.25); canvas.drawCircle(x, y, 12, f);
      f.setAlphaf(1); canvas.drawCircle(x, y, 4.2, f);
      s.setColor(Skia.Color("#9fc2ff")); s.setAlphaf(0.45); s.setStrokeWidth(1.1); canvas.drawCircle(x, y, 13 + 2 * Math.sin(t * 1.3), s);
    }
  }
  if (cfg.scrim) {
    const bg = night ? [7, 12, 21] : [248, 247, 243];
    const rgba = (a: number) => Skia.Color(`rgba(${bg[0]},${bg[1]},${bg[2]},${a})`);
    const g = Skia.Paint();
    if (cfg.scrim === "side") {
      g.setShader(Skia.Shader.MakeLinearGradient(vec(0, 0), vec(w, 0), [rgba(1), rgba(0.96), rgba(0)], [0, 0.58, 0.85], TileMode.Clamp));
      canvas.drawRect(Skia.XYWHRect(0, 0, w, h), g);
    } else { // keep the text readable: the surface washes back over the top and the foot
      g.setShader(Skia.Shader.MakeLinearGradient(vec(0, 0), vec(w * 0.9, h * 0.7), [rgba(0.97), rgba(0.8), rgba(0)], [0, 0.55, 1], TileMode.Clamp));
      canvas.drawRect(Skia.XYWHRect(0, 0, w, h), g);
      const f = Skia.Paint();
      f.setShader(Skia.Shader.MakeLinearGradient(vec(0, h), vec(0, h * 0.55), [rgba(0.88), rgba(0)], [0, 1], TileMode.Clamp));
      canvas.drawRect(Skia.XYWHRect(0, h * 0.55, w, h * 0.45), f);
    }
  }
}

function CurrentImpl({ kind, seed = 3, mode = "now", still, level, style }: { kind: TypeName; seed?: number; mode?: CurrentMode; still?: boolean; level?: SharedValue<number>; style?: ViewStyle }) {
  const th = useTheme(), reduce = useReducedMotion(), night = th.dark;
  const hue = (night ? HUE.dark : HUE.light)[kind] ?? (night ? HUE.dark : HUE.light).plan;
  const cfg = CFG[mode];
  const [box, setBox] = useState({ w: 0, h: 0 });
  const lines = useMemo(() => (box.h ? linesOf(night, seed, cfg, box.h) : []), [night, seed, cfg, box.h]);
  const t = useSharedValue(0), last = useSharedValue(0), lv = useSharedValue(-1);
  const live = !still && !reduce;
  const frames = useFrameCallback((f) => {
    "worklet";
    if (scrolling.get() || covered.get()) return;
    const ms = f.timeSinceFirstFrame;
    if (ms - last.get() < 33) return; // ~30 fps, as the mockup's loop
    last.set(ms); t.set(ms / 1000);
    lv.set(level ? level.get() : -1);
  }, false);
  // autostart is read once at mount (when the box is still 0 wide), so start and stop it here instead
  const run = live && box.w > 0;
  useEffect(() => { frames.setActive(run); return () => frames.setActive(false); }, [frames, run]);
  const { w, h } = box;
  const picture = useDerivedValue(() => createPicture((c) => { if (w && h) paint(c, w, h, t.get(), night, hue, seed, cfg, lines, lv.get()); }, { width: w || 1, height: h || 1 }), [w, h, night, hue, seed, cfg, lines]);
  return (
    <View style={[StyleSheet.absoluteFill, style]} pointerEvents="none" onLayout={(e) => { const { width, height } = e.nativeEvent.layout; if (width > 0 && height > 0 && (Math.abs(width - w) >= 1 || Math.abs(height - h) >= 1)) setBox({ w: width, h: height }); }}>
      {w > 0 && <Canvas style={StyleSheet.absoluteFill}><Picture picture={picture} /></Canvas>}
    </View>
  );
}
// memo: each current is a few hundred paths a frame; a parent re-render must not rebuild its lines.
export const Current = memo(CurrentImpl);
