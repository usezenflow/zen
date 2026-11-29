import { Children } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Tap } from "@/components/tap";
import type { Box } from "@/components/outside";
import Svg, { Circle, Path } from "react-native-svg";
import { useTheme, ff } from "@/lib/theme";

// Paths from mockups ui.js (I.*), 24px grid.
const G = {
  trash: [["path", { d: "M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5" }]],
  pin: [["path", { d: "M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" }], ["circle", { cx: 12, cy: 10, r: 2.3 }]],
  person: [["circle", { cx: 12, cy: 8, r: 3.6 }], ["path", { d: "M5 20a7 7 0 0 1 14 0" }]],
  book: [["path", { d: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5Z" }], ["path", { d: "M4 19.5V22h16" }]],
  link: [["path", { d: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" }]],
  clock: [["circle", { cx: 12, cy: 12, r: 8.5 }], ["path", { d: "M12 7.5V12l3 2" }]],
  hourglass: [["path", { d: "M7 3h10M7 21h10M8 3v3.5a4 4 0 0 0 1.6 3.2L12 12l-2.4 2.3A4 4 0 0 0 8 17.5V21M16 3v3.5a4 4 0 0 1-1.6 3.2L12 12l2.4 2.3A4 4 0 0 1 16 17.5V21" }]],
  repeat: [["path", { d: "M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4" }]],
  dots: [["circle", { cx: 6, cy: 12, r: 1 }], ["circle", { cx: 12, cy: 12, r: 1 }], ["circle", { cx: 18, cy: 12, r: 1 }]],
  warn: [["path", { d: "M12 4 3 19.5h18Z" }], ["path", { d: "M12 10v4.5M12 17.2v.1" }]],
  right: [["path", { d: "M9 6l6 6-6 6" }]],
  lock: [["path", { d: "M5 11h14v9H5Z M8 11V7.5a4 4 0 0 1 8 0V11" }]],
} as const;
export type Glyph = Exclude<keyof typeof G, "right">;

export function Gly({ name, size: asked, color, w = 2 }: { name: keyof typeof G; size: number; color: string; w?: number }) {
  const size = asked <= 20 ? asked + 2 : asked; // as icons.tsx readable(): small glyphs 2 pt up
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round">
      {/* stroke on each shape too: an inherited stroke can miss a repaint (see icons.tsx) */}
      {G[name].map((e, i) => (e[0] === "path" ? <Path key={i} stroke={color} {...e[1]} /> : <Circle key={i} stroke={color} {...e[1]} />))}
    </Svg>
  );
}

/** views.html .grp: one grouped list, a raised card with a hairline ring; rows divided by hairlines from the icon's edge (16 when there is no icon). */
export function Grp({ children, noIco }: { children: React.ReactNode; noIco?: boolean }) {
  const th = useTheme();
  return (
    <View style={[s.grp, { backgroundColor: th.raise, borderColor: th.line }]}>
      {Children.toArray(children).map((row, i) => (
        <View key={i}>
          {i > 0 && <View pointerEvents="none" style={[s.sep, { backgroundColor: th.line, left: noIco ? 16 : 50 }]} />}
          {row}
        </View>
      ))}
    </View>
  );
}

/** One detail row (views.html .rw): icon in a 22 column, text 17 ink, an optional muted second line; a tappable one takes the 44pt touch area and a chevron on a link. */
export function Meta({ icon, text, sub, tone, onPress }: { icon: Glyph; text: string; sub?: string; tone?: "link" | "red" | "warn"; onPress?: () => void }) {
  const th = useTheme();
  const color = tone === "warn" ? (th.dark ? "#ffd666" : "#946a00") : tone === "red" ? th.err : th.ink; // warn: the amber notice's own ink, no token for it
  const body = (
    <>
      <View style={s.ic}><Gly name={icon} size={20} color={th.muted} w={2} /></View>
      <View style={s.txt}>
        <Text style={[s.t, { color }]} numberOfLines={1}>{text}</Text>
        {!!sub && <Text style={[s.sub, { color: th.muted }]} numberOfLines={1}>{sub}</Text>}
      </View>
      {tone === "link" && <Gly name="right" size={18} color={th.muted} />}
    </>
  );
  return onPress ? <Tap onPress={onPress} scale={0.98} hitSlop={8} style={s.row}>{body}</Tap> : <View style={s.row}>{body}</View>;
}

/** An open line: its glyph, or a word in the glyph's place ("đến" on the end line under the start). Its pickers (children) sit in the row. */
export function EdLine({ icon, word, tone, children, ref }: { icon?: Glyph; word?: string; tone?: "red"; children: React.ReactNode; ref?: React.Ref<Box> }) {
  const th = useTheme();
  return (
    <View ref={ref} collapsable={false} style={s.ed}>
      <View style={s.ic}>{icon ? <Gly name={icon} size={20} color={tone === "red" ? th.err : th.muted} w={2} /> : <Text style={[s.word, { color: th.muted }]}>{word}</Text>}</View>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  grp: { borderRadius: 22, borderWidth: 1, overflow: "hidden" }, // .grp
  sep: { position: "absolute", top: 0, right: 0, height: 1 }, // .rw + .rw::before
  ed: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 52, paddingVertical: 8, paddingHorizontal: 16 }, // one row: its chips shrink their text to fit rather than wrap
  word: { width: 22, fontFamily: ff("500"), fontSize: 16, textAlign: "center" }, // fits the icon column
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 10, paddingHorizontal: 16 }, // .rw
  ic: { width: 22, alignItems: "center", justifyContent: "center" }, // .rw .ic
  txt: { flex: 1, minWidth: 0 },
  t: { fontFamily: ff(), fontSize: 17, lineHeight: 22 }, // .rw .lbl
  sub: { marginTop: 1, fontFamily: ff(), fontSize: 14, lineHeight: 18 }, // .rw .lbl small
});
