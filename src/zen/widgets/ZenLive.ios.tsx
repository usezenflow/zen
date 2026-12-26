import { HStack, Image, ProgressView, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  accessibilityLabel, background, clipShape, font, foregroundStyle, frame, labelsHidden, lineLimit, monospacedDigit, multilineTextAlignment, padding, progressViewStyle, tint,
} from "@expo/ui/swift-ui/modifiers";
import { createLiveActivity, type LiveActivityEnvironment } from "expo-widgets";

import type { LiveProps } from "./live";

// The running block on the lock screen and in the Dynamic Island, drawn as the app's now card: kind tile, title, times, time left, bar.
// Views here only redraw on their own through timers, so time left and the bar are timer views on start..end.
const ZenLive = (p: LiveProps, env: LiveActivityEnvironment) => {
  "widget";
  // core/palette.ts UI tokens, copied: a widget component cannot import. The Dynamic Island is always dark.
  const LIGHT = {
    task: ["#EDDCB9", "#61481B"], study: ["#CCE6D0", "#32573A"], asg: ["#E1D9F2", "#524569"],
  } as const;
  const DARK = {
    ink: "#ECEBE7", muted: "#A6A39C",
    task: ["#483B20", "#E6CA91"], study: ["#2E4332", "#B0DAB8"], asg: ["#40394D", "#D3C6F0"],
  } as const;
  const c = env.colorScheme === "dark" ? DARK : LIGHT;
  const [fill, ink] = c[p.kind] ?? c.task;
  // The banner sets no activityBackgroundTint: iOS turned the card's warm white bright yellow. Its text takes the system's styles for the glass.
  const primary = { type: "hierarchical", style: "primary" } as const, secondary = { type: "hierarchical", style: "secondary" } as const;
  // The glyph and name ZenNext.ios.tsx gives each kind.
  const glyphs = { task: "checklist", study: "pencil", asg: "doc.text" } as const;
  const names = { task: "Việc riêng", study: "Ôn bài", asg: "Hạn" } as const;
  const islandInk = DARK[p.kind]?.[1] ?? DARK.task[1];
  const f = (size: number, w: "Regular" | "Medium" | "SemiBold") => font({ family: `Geist-${w}`, size });
  const span = { lower: new Date(p.start), upper: new Date(p.end) };
  // A timer reserves its widest width; pin one that fits "1:59:59" or "59:59".
  const timerW = p.end - p.start >= 3600_000 ? 58 : 42;
  const left = (size: number, color: Parameters<typeof foregroundStyle>[0]) => (
    <Text timerInterval={span} countsDown modifiers={[f(size, "SemiBold"), monospacedDigit(), multilineTextAlignment("trailing"), foregroundStyle(color), frame({ width: timerW + (size - 15) * 3, alignment: "trailing" })]} />
  );
  const bar = (color: string) => <ProgressView timerInterval={span} countsDown={false} modifiers={[tint(color), labelsHidden()]} />; // hidden: its own elapsed-time label
  const glyph = (size: number, color: string) => <Image systemName={glyphs[p.kind] ?? glyphs.task} modifiers={[font({ size, weight: "medium" }), foregroundStyle(color)]} />;

  return {
    banner: (
      <VStack alignment="leading" spacing={8} modifiers={[padding({ vertical: 12, horizontal: 14 })]}>
        <HStack spacing={10}>
          <Image systemName={glyphs[p.kind] ?? glyphs.task} modifiers={[font({ size: 16, weight: "medium" }), foregroundStyle(ink), frame({ width: 36, height: 36 }), background(fill), clipShape("roundedRectangle", 10), accessibilityLabel(names[p.kind] ?? names.task)]} />
          <VStack alignment="leading" spacing={2}>
            <Text modifiers={[f(17, "SemiBold"), foregroundStyle(primary), lineLimit(2)]}>{p.title}</Text>
            <HStack spacing={5}>
              <Text modifiers={[f(13, "Medium"), foregroundStyle(secondary), lineLimit(1)]}>{p.times}</Text>
              <Spacer />
              <Text modifiers={[f(13, "Medium"), foregroundStyle(secondary)]}>còn</Text>
              {left(15, primary)}
            </HStack>
          </VStack>
        </HStack>
        {bar(ink)}
      </VStack>
    ),
    compactLeading: glyph(11, islandInk),
    compactTrailing: left(14, islandInk),
    minimal: <ProgressView timerInterval={span} countsDown={false} modifiers={[progressViewStyle("circular"), tint(islandInk)]} />,
    expandedLeading: glyph(15, islandInk),
    expandedCenter: (
      <VStack alignment="leading" spacing={2} modifiers={[frame({ maxWidth: Infinity, alignment: "leading" })]}>
        <Text modifiers={[f(16, "SemiBold"), foregroundStyle(DARK.ink), lineLimit(1)]}>{p.title}</Text>
        <Text modifiers={[f(13, "Medium"), foregroundStyle(DARK.muted)]}>{p.times}</Text>
      </VStack>
    ),
    expandedTrailing: left(16, DARK.ink),
    expandedBottom: bar(islandInk),
  };
};

export default createLiveActivity<LiveProps>("ZenLive", ZenLive);
