import { HStack, Image, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  aspectRatio, containerBackground, font, foregroundStyle, frame, kerning, lineHeight, lineLimit, minimumScaleFactor, padding, resizable,
  widgetURL,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

import type { WidgetData } from "./data";

// Small: exam countdown on the exam fill, the days first.
const ZenExam = (p0: WidgetData, env: WidgetEnvironment) => {
  "widget";
  const p = p0 ?? ({ short: "", home: "zen:///" } as WidgetData);
  const dark = env.colorScheme === "dark";
  // core/palette.ts UI tokens, copied: a widget component cannot import.
  const c = dark
    ? { bg: "#141413", ink: "#ECEBE7", muted: "#A6A39C" }
    : { bg: "#F5F3EE", ink: "#1C1B19", muted: "#66625A" };
  const f = (size: number, w: "Regular" | "Medium" | "SemiBold") => font({ family: `Geist-${w}`, size });
  const [bg, ink] = dark ? ["#4E372A", "#F7C0A2"] : ["#F5D7C7", "#6D4025"];
  const fill = { minWidth: 0, maxWidth: Infinity, minHeight: 0, maxHeight: Infinity } as const;

  const n = p.exam;
  if (!n) {
    return (
      <VStack alignment="leading" spacing={0} modifiers={[padding({ vertical: 14, horizontal: 16 }), frame({ ...fill, alignment: "topLeading" }), containerBackground(c.bg, "widget"), widgetURL(p.home || "zen:///")]}>
        <HStack>
          <Image assetName={dark ? "zen_logo_dark" : "zen_logo"} modifiers={[resizable(), aspectRatio({ contentMode: "fit" }), frame({ width: 22.5, height: 22.5 })]} />
          <Spacer />
          <Text modifiers={[f(13, "Medium"), foregroundStyle(c.muted)]}>{p.short ?? ""}</Text>
        </HStack>
        <Spacer />
        <Text modifiers={[f(19, "SemiBold"), kerning(-0.2), foregroundStyle(c.ink), lineHeight(24)]}>{"Chưa có lịch thi"}</Text>
      </VStack>
    );
  }

  const today = n.n.includes(":"); // on the day the number is the hour, so the date line would say it twice
  return (
    <VStack alignment="leading" spacing={0} modifiers={[padding({ vertical: 14, horizontal: 16 }), frame({ ...fill, alignment: "topLeading" }), containerBackground(bg, "widget"), widgetURL(n.url)]}>
      <Text modifiers={[f(13, "Medium"), foregroundStyle(ink), lineHeight(16)]}>Sắp thi</Text>
      <Text modifiers={[f(16, "SemiBold"), kerning(-0.2), foregroundStyle(c.ink), lineHeight(20), lineLimit(2), padding({ top: 2 })]}>{n.title}</Text>
      <Spacer minLength={0} />
      <Text modifiers={[f(28, "SemiBold"), kerning(-0.5), foregroundStyle(c.ink), lineHeight(30), lineLimit(1), minimumScaleFactor(0.6)]}>{n.n}</Text>
      <Text modifiers={[f(13, "Medium"), foregroundStyle(ink), lineHeight(15), lineLimit(1)]}>{n.unit}</Text>
      {today ? null : <Text modifiers={[f(13, "Medium"), foregroundStyle(ink), lineHeight(15), lineLimit(1), minimumScaleFactor(0.8)]}>{n.small}</Text>}
    </VStack>
  );
};

const SAMPLE: WidgetData = {
  weekday: "T2", date: "16/11", short: "T2 16", summary: "5 việc, 1 buổi học", count: "5 việc",
  exam: {
    id: "e1", title: "Giải tích 2", big: "11 ngày", small: "T6 27/11 08:00", fill: 0.6, inline: "Thi GT2 còn 11 ngày", n: "11", unit: "ngày nữa",
    url: "zen:///task/e1",
  },
  rows: [], doneLabel: "Xong (2)", tomorrow: "Mai: Cấu trúc dữ liệu 07:00",
  ahead: [], more: [], aheadHead: "", aheadCount: "", doneCount: "", dayName: "T2 16",
  art: "",
  ticked: [], home: "zen:///", listen: "zen:///?listen=1",
};

export default createWidget<WidgetData>("ZenExam", ZenExam, SAMPLE);
