import { BlurView } from "expo-blur";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useTheme } from "@/lib/theme";

/** currents.css .fade: what scrolls under a bottom control (the mic, the quick bar) washes into the page colour by 62% of the height,
 *  with a soft blur only over the bottom half: there the wash is already ~80% page, so the blur's top edge never shows. */
export function BottomFade({ h = 220 }: { h?: number }) {
  const th = useTheme();
  return (
    <View style={[s.fade, { height: h }]} pointerEvents="none">
      <BlurView intensity={2} tint={th.dark ? "dark" : "light"} style={[s.blur, { height: h / 2 }]} />
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs><LinearGradient id="fd" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={th.bg} stopOpacity={0} /><Stop offset="0.62" stopColor={th.bg} stopOpacity={1} /></LinearGradient></Defs>
        <Rect width="100%" height="100%" fill="url(#fd)" />
      </Svg>
    </View>
  );
}

const s = StyleSheet.create({
  fade: { position: "absolute", left: 0, right: 0, bottom: 0 },
  blur: { position: "absolute", left: 0, right: 0, bottom: 0 },
});
