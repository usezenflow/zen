import { HStack, Image, ProgressView, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  accessibilityLabel, aspectRatio, containerBackground, font, foregroundStyle, frame, kerning, lineHeight, lineLimit, minimumScaleFactor,
  padding, resizable, tint, widgetURL,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

import type { WidgetData } from "./data";

// Small: the next thing on its kind fill, with the time left as a number and a bar.
const ZenNext = (p0: WidgetData, env: WidgetEnvironment) => {
  "widget";
  const p = p0 ?? ({ short: "", home: "zen:///", tomorrow: "" } as WidgetData);
  const dark = env.colorScheme === "dark";
  // core/palette.ts UI tokens, copied: a widget component cannot import.
  const c = dark
    ? { bg: "#141413", ink: "#ECEBE7", muted: "#A6A39C" }
    : { bg: "#F5F3EE", ink: "#1C1B19", muted: "#66625A" };
  // The app's badge per kind (components/ui/type-badge.tsx): fill and ink from core/palette.ts, glyph, name read aloud.
  const fills: Record<string, string[]> = dark
    ? { lec: ["#2B404D", "#A8D5F0"], asg: ["#40394D", "#D3C6F0"], exam: ["#4E372A", "#F7C0A2"], study: ["#2E4332", "#B0DAB8"], task: ["#483B20", "#E6CA91"], dnd: ["#3F3D37", "#D1CDC3"], hol: ["#4E3639", "#F5BDC4"] }
    : { lec: ["#C9E2F2", "#295269"], asg: ["#E1D9F2", "#524569"], exam: ["#F5D7C7", "#6D4025"], study: ["#CCE6D0", "#32573A"], task: ["#EDDCB9", "#61481B"], dnd: ["#E0DED7", "#504D44"], hol: ["#F4D5D9", "#6C3E45"] };
  const glyphs = { lec: "book.closed", asg: "doc.text", exam: "graduationcap", study: "pencil", task: "checklist", dnd: "minus.circle", hol: "sun.max" } as const;
  const names = { lec: "Lịch học", asg: "Hạn", exam: "Kỳ thi", study: "Ôn bài", task: "Việc riêng", dnd: "Giờ bận", hol: "Cả ngày" };
  const f = (size: number, w: "Regular" | "Medium" | "SemiBold") => font({ family: `Geist-${w}`, size });
  const fill = { minWidth: 0, maxWidth: Infinity, minHeight: 0, maxHeight: Infinity } as const;

  const n = p.next;
  if (!n) {
    return (
      <VStack alignment="leading" spacing={0} modifiers={[padding({ vertical: 14, horizontal: 16 }), frame({ ...fill, alignment: "topLeading" }), containerBackground(c.bg, "widget"), widgetURL(p.home || "zen:///")]}>
        <HStack>
          <Image assetName={dark ? "zen_logo_dark" : "zen_logo"} modifiers={[resizable(), aspectRatio({ contentMode: "fit" }), frame({ width: 22.5, height: 22.5 })]} />
          <Spacer />
          <Text modifiers={[f(13, "Medium"), foregroundStyle(c.muted)]}>{p.short ?? ""}</Text>
        </HStack>
        <Spacer />
        <Text modifiers={[f(19, "SemiBold"), kerning(-0.2), foregroundStyle(c.ink), lineHeight(24)]}>{"Xong hết\nhôm nay"}</Text>
        {p.tomorrow ? (
          <Text modifiers={[f(14, "Regular"), foregroundStyle(c.muted), lineLimit(2), padding({ top: 4 })]}>{p.tomorrow}</Text>
        ) : null}
      </VStack>
    );
  }

  const kind = n.kind ?? "task", [bg, ink] = fills[kind];
  return (
    <VStack alignment="leading" spacing={0} modifiers={[padding({ vertical: 14, horizontal: 16 }), frame({ ...fill, alignment: "topLeading" }), containerBackground(bg, "widget"), widgetURL(n.url)]}>
      <HStack spacing={6}>
        <Image systemName={glyphs[kind]} modifiers={[font({ size: 13, weight: "medium" }), foregroundStyle(ink), accessibilityLabel(names[kind])]} />
        <Text modifiers={[f(13, "Medium"), foregroundStyle(ink), lineHeight(16), lineLimit(1)]}>{n.label}</Text>
      </HStack>
      <Text modifiers={[f(16, "SemiBold"), kerning(-0.2), foregroundStyle(c.ink), lineHeight(20), lineLimit(2), padding({ top: 2 })]}>{n.title}</Text>
      <Spacer minLength={0} />
      <Text modifiers={[f(28, "SemiBold"), kerning(-0.5), foregroundStyle(c.ink), lineHeight(30), lineLimit(1), minimumScaleFactor(0.6)]}>{n.big}</Text>
      <Text modifiers={[f(13, "Medium"), foregroundStyle(ink), lineHeight(16), lineLimit(1), minimumScaleFactor(0.8)]}>{n.small}</Text>
      <ProgressView value={Math.max(0, Math.min(1, n.fill))} modifiers={[tint(ink), padding({ top: 5 })]} />
    </VStack>
  );
};

const SAMPLE: WidgetData = {
  weekday: "T2", date: "16/11", short: "T2 16", summary: "5 việc, 1 buổi học", count: "5 việc",
  next: {
    id: "s1", title: "Ôn Giải tích", type: "plan", kind: "study", label: "Tiếp theo", big: "10p", small: "đến 14:30", mins: "10′", at: "14:30",
    fill: 0.35, rect: "14:30, còn 10p", left: "còn 10p", url: "zen:///task/s1",
  },
  rows: [], doneLabel: "Xong (2)", tomorrow: "Mai: Cấu trúc dữ liệu 07:00",
  ahead: [], more: [], aheadHead: "", aheadCount: "", doneCount: "", dayName: "T2 16",
  art: "",
  ticked: [], home: "zen:///", listen: "zen:///?listen=1",
};

export default createWidget<WidgetData>("ZenNext", ZenNext, SAMPLE);
