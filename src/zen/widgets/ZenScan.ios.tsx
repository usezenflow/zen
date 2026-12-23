import { Circle, HStack, Image, Spacer, Text, VStack, ZStack } from "@expo/ui/swift-ui";
import { aspectRatio, containerBackground, font, foregroundStyle, frame, padding, resizable, widgetURL } from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

import type { WidgetData } from "./data";
import { SAMPLE } from "./ZenTalk.ios";

// Small: capture. A widget cannot take the photo, so it opens the app with the camera up (mockups/widgets.html `scan`).
const ZenScan = (_: WidgetData, env: WidgetEnvironment) => {
  "widget";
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
        containerBackground(c.bg, "widget"), widgetURL("zen:///?scan=1"),
      ]}>
      <HStack>
        <Image assetName={dark ? "zen_logo_dark" : "zen_logo"} modifiers={[resizable(), aspectRatio({ contentMode: "fit" }), frame({ width: 22.5, height: 22.5 })]} />
        <Spacer />
        <Text modifiers={[font({ family: "Geist-Medium", size: 13 }), foregroundStyle(c.muted)]}>Chụp</Text>
      </HStack>
      <Spacer minLength={0} />
      <ZStack>
        <Circle modifiers={[foregroundStyle(full ? c.chip : "clear"), frame({ width: 87.5, height: 87.5 })]} />
        <Circle modifiers={[foregroundStyle(full ? c.ink : "clear"), frame({ width: 72.5, height: 72.5 })]} />
        <Image systemName="camera" modifiers={[font({ size: 30, weight: "regular" }), foregroundStyle(c.bg)]} />
      </ZStack>
    </VStack>
  );
};

export default createWidget<WidgetData>("ZenScan", ZenScan, SAMPLE);
