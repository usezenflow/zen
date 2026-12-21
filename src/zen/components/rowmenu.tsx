import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Icon } from "@/components/icons";
import Animated, { FadeOut, ZoomIn } from "react-native-reanimated";
import { Tap, EASE } from "@/components/tap";
import type { Item } from "@/components/menu";
import { useTheme, ff, space } from "@/lib/theme";
import { t } from "@/lib/i18n";
import type { Task } from "@/lib/types";

/** A sitting or a split task's items: one sitting more; one less only while two are open. A plain open task gets "more" only. */
export function sittingItems(x: Task, tasks: Task[], on: { more: (parent: Task) => void; less: (parent: Task) => void }): Item[] {
  if (x.doneAt || x.deletedAt) return [];
  const parentId = x.parentId ?? x.id, open = tasks.filter((c) => c.parentId === parentId && !c.doneAt && !c.deletedAt);
  // A single-instance task (no repeat, no section) is split on the first "more": addSitting makes it its own first sitting.
  if (!open.length && (x.parentId || x.rrule || x.seriesId || x.section)) return [];
  const parent = tasks.find((p) => p.id === parentId) ?? x;
  return [
    { label: t("itemMore"), icon: "clock", onPress: () => on.more(parent) },
    ...(open.length > 1 ? [{ label: t("itemLess"), icon: "minus" as const, onPress: () => on.less(parent) }] : []),
  ];
}

/**
 * mockups/currents-capture.html .menu2: a raised card, radius 18, rows 52 tall (icon 20 muted, text 17, gap 12, padding 0 16),
 * a 1px line between rows and a hairline ring; night takes the pill line and a deeper shadow. The shadow sits on the outer view
 * so the inner card can clip the rows to the radius.
 */
export function MenuPanel({ items, onPick, style, origin = "top right" }: { items: Item[]; onPick: (i: Item) => void; style?: StyleProp<ViewStyle>; origin?: string }) {
  const th = useTheme();
  return (
    <Animated.View entering={ZoomIn.duration(180).easing(EASE)} exiting={FadeOut.duration(120)} style={[s.menu, th.dark ? s.menuNight : s.menuInk, { transformOrigin: origin }, style]}>
      <View style={[s.card, { backgroundColor: th.raise }]}>
        {items.map((i, k) => (
          <Tap variant="row" key={i.label} onPress={() => onPick(i)} accessibilityRole="menuitem" style={[s.mi, k > 0 && { borderTopWidth: 1, borderTopColor: th.line }]}>
            <Icon name={i.icon} size={20} color={i.destructive ? th.err : th.muted} />
            <Text numberOfLines={1} style={[s.t, { color: i.destructive ? th.err : th.ink }]}>{i.label}</Text>
          </Tap>
        ))}
      </View>
      <View pointerEvents="none" style={[s.ring, { borderColor: th.dark ? th.pillLine : th.line }]} />
    </Animated.View>
  );
}

/** Where a row's menu of `n` items goes, in window coordinates (the SafeAreaView's absolute children start at its outer edge, not under the inset):
 *  under the row, or over it when it would run into the mic at the bottom; never on the row itself. */
export function menuTop(bottom: number, top: number, n: number, winH: number, insetTop: number, insetBottom: number, dock = 90): number {
  const h = n * 52 + 1;
  return bottom + 4 + h <= winH - insetBottom - dock || top - 4 - h < insetTop ? bottom + 4 : top - 4 - h;
}

/** Dropdown under a row, centred on the screen; `right`: under a trigger at the right edge (the kind chip), its right edge on the gutter,
 *  or `rightAt` from the window's right edge (a trigger inside a card). `up`: it opens above its trigger, so it grows from its bottom. Outside tap closes. */
export function RowMenu({ items, top, onClose, right, rightAt, up, left }: { items: Item[]; top: number; onClose: () => void; right?: boolean; rightAt?: number; up?: boolean; left?: number }) {
  const r = right || rightAt !== undefined;
  return (
    <>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="close" />
      <View pointerEvents="box-none" style={[s.center, { top }, r && { paddingRight: rightAt ?? space.gutter }, left !== undefined && { paddingLeft: left }]}>
        <MenuPanel items={items} onPick={(i) => { onClose(); i.onPress(); }} origin={`${up ? "bottom" : "top"} ${left !== undefined ? "left" : r ? "right" : "center"}`} style={{ alignSelf: left !== undefined ? "flex-start" : r ? "flex-end" : "center" }} />
      </View>
    </>
  );
}

const s = StyleSheet.create({
  menu: { zIndex: 25, minWidth: 200, alignSelf: "flex-start", borderRadius: 18 },
  menuInk: { boxShadow: "0 16px 40px -18px rgba(0,0,0,0.45)" },
  menuNight: { boxShadow: "0 20px 40px -20px rgba(0,0,0,0.8)" },
  card: { borderRadius: 18, overflow: "hidden" },
  ring: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: 18, borderWidth: 1 },
  center: { position: "absolute", left: 0, right: 0 },
  mi: { height: 52, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 12 },
  t: { flexShrink: 1, fontSize: 17, lineHeight: 22, fontFamily: ff("400") },
});
