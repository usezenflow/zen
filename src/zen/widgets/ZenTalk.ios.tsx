import { Circle, HStack, Image, Spacer, Text, VStack, ZStack } from "@expo/ui/swift-ui";
import { aspectRatio, containerBackground, font, foregroundStyle, frame, kerning, padding, resizable, widgetURL } from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

import type { WidgetData } from "./data";

// Small: talk. A widget cannot hold the mic, so it opens the app already listening (mockups/widgets.html `talk`).
const ZenTalk = (p0: WidgetData, env: WidgetEnvironment) => {
  "widget";
  const listen = p0?.listen || "zen:///?listen=1";
  const dark = env.colorScheme === "dark";
  // A tinted home screen paints every opaque shape one colour, which would swallow the glyph: no discs there.
  const full = (env.widgetRenderingMode ?? "fullColor") === "fullColor";
  // core/palette.ts UI tokens, copied: a widget component cannot import.
  const c = dark
    ? { bg: "#141413", ink: "#ECEBE7", muted: "#A6A39C", chip: "#252422" }
    : { bg: "#F5F3EE", ink: "#1C1B19", muted: "#66625A", chip: "#ECE9E1" };

  return (
    <VStack
      spacing={0}
      modifiers={[
        padding({ vertical: 14, horizontal: 16 }), frame({ maxWidth: Infinity, maxHeight: Infinity }),
        containerBackground(c.bg, "widget"), widgetURL(listen),
      ]}>
      <HStack>
        <Image assetName={dark ? "zen_logo_dark" : "zen_logo"} modifiers={[resizable(), aspectRatio({ contentMode: "fit" }), frame({ width: 22.5, height: 22.5 })]} />
        <Spacer />
        <Text modifiers={[font({ family: "Geist-SemiBold", size: 15 }), kerning(-0.2), foregroundStyle(c.muted)]}>zen</Text>
      </HStack>
      <Spacer minLength={0} />
      <ZStack>
        <Circle modifiers={[foregroundStyle(full ? c.chip : "clear"), frame({ width: 87.5, height: 87.5 })]} />
        <Circle modifiers={[foregroundStyle(full ? c.ink : "clear"), frame({ width: 72.5, height: 72.5 })]} />
        <Image systemName="mic" modifiers={[font({ size: 30, weight: "regular" }), foregroundStyle(c.bg)]} />
      </ZStack>
    </VStack>
  );
};

export const SAMPLE: WidgetData = {
  weekday: "T2", date: "16/11", short: "T2 16", summary: "5 việc, 1 buổi học", count: "5 việc",
  rows: [], doneLabel: "", tomorrow: "",
  ahead: [], more: [], aheadHead: "", aheadCount: "", doneCount: "", dayName: "T2 16",
  art: "",
  ticked: [], home: "zen:///", listen: "zen:///?listen=1",
};

export default createWidget<WidgetData>("ZenTalk", ZenTalk, SAMPLE);
