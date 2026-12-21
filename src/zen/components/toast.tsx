import { bolded } from "@/components/bold";
import { Current } from "@/components/current";
import type { TypeName } from "@/lib/theme";
import { useEffect, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { BlurView } from "expo-blur";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { Easing, Keyframe, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { EASE, settle, Tap } from "@/components/tap";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t } from "@/lib/i18n";
import { useTheme, ff } from "@/lib/theme";

// Lift-out stays a short fade and drift; the drop-in is a light spring.
// Quick and opaque: it slides down from above in 200 ms with no fade (a fading card is see-through, and its shadow ghosts), and slides back up in 130 ms.
const toastIn = new Keyframe({ 0: { transform: [{ translateY: -90 }] }, 100: { transform: [{ translateY: 0 }], easing: EASE } }).duration(200);
const toastOut = new Keyframe({ 0: { transform: [{ translateY: 0 }] }, 100: { transform: [{ translateY: -90 }], easing: EASE } }).duration(130);

// The current under the glass is the task's own palette (artOf) when a caller passes `art`; a toast with no task (backup, disconnect, error)
// rotates through the palettes by a stable hash of its text, errors use clay.
const ROTATE: TypeName[] = ["plan", "night", "lecture", "exam", "assignment", "clay"];
const hashText = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
export function artFor(text: string, error?: boolean, art?: TypeName): TypeName {
  return art ?? (error ? "clay" : ROTATE[hashText(text) % ROTATE.length]);
}

/**
 * The glass toast (mockup .toast): a frosted card, radius 26, the task's current at .35 behind the text, the message with a sub line,
 * and one action in ink on the right (an alternative sits beside it). Swipe it up or sideways to put it away (`onDismiss`); `ms` runs a
 * hairline countdown over the auto-dismiss time. `error`: a small red dot before the message. `lead`: drawn left of the text (the update ring).
 */
export function Toast({ text, sub, onAction, actionLabel, onAlt, altLabel, altPlain, altSolid, error, onDismiss, lead, art, ms }: {
  text: string; sub?: string; onAction?: () => void; actionLabel?: string; onAlt?: () => void; altLabel?: string; altPlain?: boolean; altSolid?: boolean; error?: boolean; onDismiss?: () => void; lead?: ReactNode;
  art?: TypeName; ms?: number;
}) {
  const th = useTheme();
  const tileArt = artFor(text, error, art);
  const top = useSafeAreaInsets().top + 8; // below the status bar, as the mockup's top 58
  const alt = onAlt && altLabel;
  const x = useSharedValue(0), y = useSharedValue(0), left = useSharedValue(1);
  useEffect(() => { if (ms) left.set(withTiming(0, { duration: ms, easing: Easing.linear })); }, [ms, left]);
  const bar = useAnimatedStyle(() => ({ width: `${left.get() * 100}%` }));
  const pan = usePanGesture({
    testID: "toast", // tests drive the dismiss swipe by this id; RNGH drops it from release builds
    enabled: !!onDismiss,
    onUpdate: (e) => { "worklet"; x.set(e.translationX); y.set(Math.min(0, e.translationY)); },
    onDeactivate: (e) => {
      "worklet";
      if (Math.abs(e.translationX) > 80 || e.translationY < -40) {
        // carry it off the way it was going, then let it go
        x.set(withTiming(Math.abs(e.translationX) > 80 ? Math.sign(e.translationX) * 400 : x.get(), { duration: 160 }));
        y.set(withTiming(Math.abs(e.translationX) > 80 ? y.get() : -160, { duration: 160 }, (ok) => { if (ok && onDismiss) scheduleOnRN(onDismiss); }));
      } else { x.set(settle(0)); y.set(settle(0)); }
    },
  });
  const drag = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }] }));
  // the glass has no token of its own (mockup .toast): light rgba(251,250,247,.55), night rgba(10,16,27,.5)
  const glass = th.dark ? "rgba(10, 16, 27, 0.5)" : "rgba(251, 250, 247, 0.55)";
  return (
    <GestureDetector gesture={pan}>
    <Animated.View style={[s.drag, { top }, drag]}>
    {/* the float: the shadow sits on this outer view, since the glass body clips its own corners */}
    <Animated.View entering={toastIn} exiting={toastOut} style={[s.toast, { shadowColor: th.dark ? "#000" : "#13213a", shadowOpacity: th.dark ? 0.8 : 0.45 }]}>
      {/* with an alternative pill the actions drop to their own full-width row under the text; text-only actions stay on the one row */}
      {/* VoiceOver / TalkBack: the action and the dismiss are actions on the toast itself (escape is the two-finger scrub) */}
      <View accessible={false} accessibilityActions={[...(onAction ? [{ name: "activate", label: actionLabel ?? t("undo") }] : []), ...(onDismiss ? [{ name: "escape" }, { name: "dismiss", label: t("close") }] : [])]}
        onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === "activate") onAction?.(); else onDismiss?.(); }}
        style={[s.body, alt && s.bodyStack, { borderColor: th.dark ? "rgba(255, 255, 255, 0.1)" : "rgba(255, 255, 255, 0.7)" }]}>
        <BlurView intensity={40} tint={th.dark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: glass }]} />
        <Current mode="toast" kind={tileArt} seed={2} style={{ opacity: 0.35 }} />
        <View style={s.line}>
          {lead}
          <View style={s.tx} accessibilityRole={error ? "alert" : undefined}>
            <View style={s.msgRow}>
              {!!error && <View style={[s.errDot, { backgroundColor: th.err }]} />}
              <Text numberOfLines={2} style={[s.msg, { color: th.ink }]}>{bolded(text, { fontFamily: ff("500") })}</Text>
            </View>
            {!!sub && <Text numberOfLines={sub.includes("\n") ? 6 : 2} style={[s.sub, { color: th.muted }]}>{bolded(sub, { color: th.ink, fontFamily: ff("500") })}</Text>}
          </View>
        </View>
        {(!!alt || !!onAction) && (
          <View style={[s.acts, alt && s.actsEnd]}>
            {/* mockup .alt: an outline pill; the proposal (altSolid, .alt.go2) is the one solid ink pill */}
            {alt && <Tap onPress={onAlt} hitSlop={8} style={[s.altPill, { borderColor: altSolid ? "transparent" : th.line, backgroundColor: altSolid ? th.ink : "transparent" }]}><Text numberOfLines={1} style={[s.at, { color: altSolid ? th.onAccent : th.ink }]}>{altPlain ? altLabel : t("orWhen", { when: altLabel })}</Text></Tap>}
            {onAction && (
              <Tap onPress={onAction} hitSlop={8} style={s.a} accessibilityRole="button">
                <Text numberOfLines={1} style={[s.at, { color: th.ink }]}>{actionLabel ?? t("undo")}</Text>
              </Tap>
            )}
          </View>
        )}
        {!!ms && <View style={s.track} pointerEvents="none"><Animated.View style={[s.fill, { backgroundColor: th.dark ? "rgba(242,243,245,0.2)" : "rgba(13,13,15,0.2)" }, bar]} /></View>}
      </View>
    </Animated.View>
    </Animated.View>
    </GestureDetector>
  );
}

const s = StyleSheet.create({
  drag: { position: "absolute", left: 14, right: 14, zIndex: 30 },
  toast: { borderRadius: 26, shadowOffset: { width: 0, height: 16 }, shadowRadius: 20, elevation: 8 }, // mockup .toast float: 0 16 40 -20
  body: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 76, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 26, borderWidth: 1, overflow: "hidden" },
  tx: { flex: 1, minWidth: 0 },
  msgRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  errDot: { width: 7, height: 7, borderRadius: 4 },
  msg: { flexShrink: 1, fontSize: 16, lineHeight: 21, fontFamily: ff("500") },
  sub: { marginTop: 2, fontSize: 14, lineHeight: 19, fontFamily: ff("400") },
  bodyStack: { flexDirection: "column", alignItems: "stretch", gap: 10 },
  line: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 14 },
  acts: { flexDirection: "row", alignItems: "center", gap: 14 },
  actsEnd: { justifyContent: "flex-end" },
  a: { minHeight: 40, justifyContent: "center" },
  altPill: { height: 36, paddingHorizontal: 14, borderRadius: 99, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  at: { fontSize: 15, lineHeight: 20, fontFamily: ff("600") },
  track: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2 },
  fill: { height: 2 },
});
