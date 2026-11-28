import { HStack, Image, RoundedRectangle, Spacer, Text, VStack, ZStack } from "@expo/ui/swift-ui";
import {
  aspectRatio, clipped, containerBackground, font, foregroundStyle, frame, kerning, lineHeight, lineLimit, padding,
  resizable, strokeBorder, widgetURL,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

import type { WidgetData } from "./data";

// Small: exam countdown on dusk line-field art (artOf(exam) === "assignment"), days left in the battery meter (mockups/widgets.html `exam`).
const ZenExam = (p0: WidgetData, env: WidgetEnvironment) => {
  "widget";
  const p = p0 ?? ({ short: "", home: "zen:///" } as WidgetData);
  const dark = env.colorScheme === "dark";
  const full = (env.widgetRenderingMode ?? "fullColor") === "fullColor";
  // currents.css tokens (.ink light, .night dark); copied because the widget bundle cannot import theme.ts.
  const c = dark
    ? { bg: "#04070d", ink: "#e9eef7", muted: "#8f9bb0", line: "#1a2232", chip: "#0b111c", card: "#070c15", ok: "#35e0b0" }
    : { bg: "#f4f3ef", ink: "#13213a", muted: "#5f6675", line: "#dedcd4", chip: "#ebe9e2", card: "#f8f7f3", ok: "#2f6f5e" };
  const FACE = {
    regular: "BeVietnamPro-Regular", medium: "BeVietnamPro-Medium",
    title: "Lexend-Light", big: "Lexend-ExtraLight",
  } as const;
  const f = (size: number, face: keyof typeof FACE = "regular") => font({ family: FACE[face], size });
  const fill = { minWidth: 0, maxWidth: Infinity, minHeight: 0, maxHeight: Infinity } as const;

  const n = p.exam;
  if (!n) {
    return (
      <VStack alignment="leading" spacing={0} modifiers={[padding({ vertical: 16, horizontal: 17 }), frame({ ...fill, alignment: "topLeading" }), containerBackground(c.bg, "widget"), widgetURL(p.home || "zen:///")]}>
        <HStack>
          <Image assetName={dark ? "zen_logo_dark" : "zen_logo"} modifiers={[resizable(), aspectRatio({ contentMode: "fit" }), frame({ width: 22.5, height: 22.5 })]} />
          <Spacer />
          <Text modifiers={[f(13.5, "medium"), foregroundStyle(c.muted)]}>{p.short ?? ""}</Text>
        </HStack>
        <Spacer />
        <Text modifiers={[f(19, "title"), kerning(-0.4), foregroundStyle(c.ink), lineHeight(23)]}>{"Chưa có kỳ thi nào sắp tới"}</Text>
      </VStack>
    );
  }

  const pal = ["#5c1450", "#c21f86", "#2e2478"];
  const h = Math.max(0, Math.min(1, n.fill)) * 41.25;
  return (
    <ZStack
      alignment="topLeading"
      modifiers={[
        containerBackground({ type: "linearGradient", colors: pal, startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }, "widget"),
        widgetURL(n.url),
      ]}>
      {full ? <Image assetName={"zen_art_assignment" + (dark ? "_dark" : "")} modifiers={[resizable(), aspectRatio({ contentMode: "fill" }), frame(fill), clipped()]} /> : null}
      <VStack alignment="leading" spacing={0} modifiers={[padding({ vertical: 16, horizontal: 17 }), frame({ ...fill, alignment: "topLeading" })]}>
        <Text modifiers={[f(13, "medium"), foregroundStyle(c.muted)]}>{"SẮP THI"}</Text>
        <Text modifiers={[f(19, "title"), foregroundStyle(c.ink), kerning(-0.4), lineHeight(23), lineLimit(2), padding({ top: 5 })]}>{n.title}</Text>
        <Spacer minLength={0} />
        <HStack spacing={10}>
          <RoundedRectangle
            cornerRadius={6.25}
            modifiers={[
              foregroundStyle(c.ink), frame({ width: 7.5, height: h }), padding({ bottom: 3.75 }),
              frame({ width: 15, height: 45, alignment: "bottom" }),
              strokeBorder({ content: c.ink, style: { lineWidth: 1.875 }, shape: "roundedRectangle", cornerRadius: 8.75 }),
            ]}
          />
          <VStack alignment="leading" spacing={1.5}>
            <Text modifiers={[f(30, "big"), kerning(-0.6), foregroundStyle(c.ink), lineHeight(30), lineLimit(1)]}>{n.big}</Text>
            <Text modifiers={[f(14, "medium"), foregroundStyle(c.muted), lineLimit(1)]}>{n.small}</Text>
          </VStack>
        </HStack>
      </VStack>
    </ZStack>
  );
};

const SAMPLE: WidgetData = {
  weekday: "T2", date: "16/11", short: "T2 16", summary: "5 việc, 1 tiết học", count: "5 việc",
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
