import { StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { Icon } from "@/components/art";
import { Mark } from "@/components/animals";
import { fadeIn, fadeOut, Tap } from "@/components/tap";
import { t } from "@/lib/i18n";
import { useTheme, ff } from "@/lib/theme";

/** currents-views.html loading and currents.js STATES: the Coil while the first school sync runs, the Flock when it failed. Full screen, no dock. */
export function LogoState({ state, onRetry, onLater, title, sub }: { state: "load" | "err"; onRetry?: () => void; onLater?: () => void; title?: string; sub?: string }) {
  const th = useTheme();
  const err = state === "err";
  return (
    <Animated.View entering={fadeIn} exiting={fadeOut} style={[StyleSheet.absoluteFill, s.wrap, { backgroundColor: th.bg }]} accessibilityLiveRegion="polite">
      <View style={s.col}>
        <Mark kind={err ? "flock" : "coil"} size={96} />
        <Text style={[s.h, { color: th.ink }]}>{title ?? t(err ? "syncErrT" : "syncLoadT")}</Text>
        <Text style={[s.sub, { color: th.muted }]}>{sub ?? t(err ? "syncErrSub" : "syncLoadSub")}</Text>
        {err && <>
          <Tap onPress={onRetry} style={[s.btn, { backgroundColor: th.ink }]} accessibilityRole="button"><Icon name="refresh" size={18} color={th.bg} w={2} /><Text style={[s.bt, { color: th.bg }]}>{t("retry")}</Text></Tap>
          <Tap onPress={onLater} hitSlop={8} accessibilityRole="button"><Text style={[s.ghost, { color: th.muted }]}>{t("notNow")}</Text></Tap>
        </>}
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { zIndex: 40, paddingHorizontal: 24, justifyContent: "center" },
  // .state: centred column, gap 14 (centred on screen, not 150 from the top as in the mockup)
  col: { alignItems: "center", gap: 14 },
  h: { fontSize: 17, lineHeight: 24, fontFamily: ff("400"), textAlign: "center" }, // .tt: 17, weight 400, ink
  sub: { maxWidth: 220, fontSize: 15, lineHeight: 22, fontFamily: ff("400"), textAlign: "center" }, // .ts: 15, muted, max 26ch
  btn: { alignSelf: "stretch", height: 56, borderRadius: 99, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  bt: { fontSize: 17, fontFamily: ff("600") },
  ghost: { fontSize: 15, fontFamily: ff("500") },
});

/** The app's first screen: the Coil with start-up words. The native splash is a plain background, this takes over at once. */
export const Boot = () => <LogoState state="load" title={t("bootT")} sub={t("bootSub")} />;
