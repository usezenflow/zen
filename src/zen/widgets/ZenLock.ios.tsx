import { AccessoryWidgetBackground, Gauge, Text, VStack, ZStack } from "@expo/ui/swift-ui";
import {
  clipShape, containerBackground, font, foregroundStyle, frame, gaugeStyle, kerning, lineHeight, lineLimit, monospacedDigit, opacity, padding, widgetURL,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

import type { WidgetData } from "./data";

// Lock screen: monochrome, drawn by the system (vibrant), set in the app's Geist. Inline: nearest exam. Circle: minutes to next.
// Rectangle: next, with the now card's bar while it runs.
// shortcut: no koi mark before the inline line (an inline accessory draws only Text and an SF Symbol), upgrade with a template symbol image if needed.
// shortcut: no bottom-right "tap to talk" lock control, expo-widgets 58 has no ControlWidget; upgrade when it ships one (or add a native target via a config plugin).
const ZenLock = (p0: WidgetData, env: WidgetEnvironment) => {
  "widget";
  const p = p0 ?? ({ short: "", home: "zen:///", tomorrow: "" } as WidgetData);
  const f = (size: number, w: "Regular" | "Medium" | "SemiBold") => font({ family: `Geist-${w}`, size });
  const n = p.next;
  const running = !!n && (n.ring ?? 0) > 0;
  const base = [containerBackground("clear", "widget"), widgetURL(n?.url ?? (p.home || "zen:///"))];

  // iOS prints the date right before this line, so it carries only the news.
  if (env.widgetFamily === "accessoryInline") {
    return <Text modifiers={base}>{p.exam?.inline ?? n?.title ?? p.short ?? ""}</Text>;
  }

  if (env.widgetFamily === "accessoryCircular") {
    return (
      <ZStack modifiers={base}>
        <AccessoryWidgetBackground />
        {n ? (
          <Gauge
            value={Math.max(0, Math.min(1, n.ring ?? n.fill))}
            modifiers={[gaugeStyle("circularCapacity"), foregroundStyle("#ffffff")]}
            currentValueLabel={
              <VStack spacing={-2}>
                <Text modifiers={[f(17, "SemiBold"), kerning(-0.3), monospacedDigit()]}>{n.mins}</Text>
                <Text modifiers={[f(11, "Medium"), opacity(0.75), monospacedDigit()]}>{n.at}</Text>
              </VStack>
            }
          />
        ) : (
          <Text modifiers={[f(16, "SemiBold"), kerning(-0.3), lineLimit(1)]}>{p.short ?? ""}</Text>
        )}
      </ZStack>
    );
  }

  return (
    <ZStack alignment="leading" modifiers={base}>
      <AccessoryWidgetBackground modifiers={[clipShape("roundedRectangle", 17.5)]} />
      <VStack alignment="leading" spacing={2} modifiers={[padding({ vertical: 9, horizontal: 12 }), frame({ maxWidth: Infinity, alignment: "leading" })]}>
        <Text modifiers={[f(16, "SemiBold"), kerning(-0.2), lineHeight(19), lineLimit(1)]}>{n ? n.title : "Xong hết hôm nay"}</Text>
        <Text modifiers={[f(14, "Medium"), opacity(0.75), lineHeight(17), lineLimit(running ? 1 : 2), monospacedDigit()]}>{n ? n.rect : p.tomorrow || p.short || ""}</Text>
        {running ? <Gauge value={Math.min(1, n.ring ?? 0)} modifiers={[gaugeStyle("linearCapacity"), padding({ top: 3 })]} /> : null}
      </VStack>
    </ZStack>
  );
};

const SAMPLE: WidgetData = {
  weekday: "T2", date: "16/11", short: "T2 16", summary: "5 việc, 1 tiết học", count: "5 việc",
  next: {
    id: "s1", title: "Ôn Giải tích", type: "plan", label: "Tiếp theo", big: "10p", small: "đến 14:30", mins: "10′", at: "14:30",
    fill: 0.35, rect: "14:30, còn 10p", left: "còn 10p", url: "zen:///task/s1",
  },
  rows: [], doneLabel: "", tomorrow: "Mai: Cấu trúc dữ liệu 07:00",
  ahead: [], more: [], aheadHead: "", aheadCount: "", doneCount: "", dayName: "T2 16",
  exam: {
    id: "e1", title: "Giải tích 2", big: "11 ngày", small: "T6 27/11 08:00", fill: 0.6, inline: "Thi GT2 còn 11 ngày", n: "11", unit: "ngày nữa",
    url: "zen:///task/e1",
  },
  art: "",
  ticked: [], home: "zen:///", listen: "zen:///?listen=1",
};

export default createWidget<WidgetData>("ZenLock", ZenLock, SAMPLE);
