import { Box, Button, Column, Image, Row, Text } from "@expo/ui/jetpack-compose";
import { background, cornerRadius, fillMaxSize, fillMaxWidth, padding, size } from "@expo/ui/jetpack-compose/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";
import type { WidgetData } from "./data";
import { SAMPLE } from "./ZenNext.android";

// Small: exam countdown on the exam fill, the days first.
function ZenExam(p0: WidgetData, env: WidgetEnvironment) {
  "widget";
  const base = p0 ?? ({ short: "", home: "zen:///" } as WidgetData);
  const now = Date.now(), due = (base.tl ?? []).reduce<NonNullable<WidgetData["tl"]>[number] | undefined>((a, x) => (x.at <= now ? x : a), undefined);
  const p: WidgetData = due ? { ...base, ...due.p } : base;
  const dark = env.colorScheme === "dark";
  // core/palette.ts tokens; copied because the widget bundle cannot import it (build.test.ts keeps the copies equal).
  const c = dark
    ? { bg: "#141413", ink: "#ECEBE7", muted: "#A6A39C", chip: "#252422", card: "#252422" }
    : { bg: "#F5F3EE", ink: "#1C1B19", muted: "#66625A", chip: "#ECE9E1", card: "#FFFEFB" };
  const exam = dark ? ["#4E372A", "#F7C0A2"] : ["#F5D7C7", "#6D4025"], fill = exam[0], ink = exam[1];
  const tap = (target: string) => ({ target }) as object;
  const e = p.exam;
  if (!e) {
    return (
      <Button {...tap(p.home || "zen:///")} modifiers={[fillMaxSize()]}>
        <Box modifiers={[fillMaxSize(), cornerRadius(28), background(c.bg), padding(14, 14, 14, 14)]}>
          <Row verticalAlignment="center" modifiers={[fillMaxWidth()]}>
            <Image source={{ uri: dark ? "zen_logo_dark" : "zen_logo" }} contentScale="fit" contentDescription={null} modifiers={[size(24, 24)]} />
            <Box contentAlignment="centerEnd" modifiers={[fillMaxWidth()]}>
              <Text color={c.muted} maxLines={1} style={{ fontFamily: "Geist-Medium", fontSize: 13 }}>{p.short ?? ""}</Text>
            </Box>
          </Row>
          <Box contentAlignment="bottomStart" modifiers={[fillMaxSize()]}>
            <Text color={c.ink} maxLines={2} style={{ fontFamily: "Geist-SemiBold", fontSize: 20, fontWeight: "bold" }}>Chưa có lịch thi</Text>
          </Box>
        </Box>
      </Button>
    );
  }
  const today = e.n.includes(":"); // on the day the number is the hour, so the date line would say it twice
  return (
    <Button {...tap(e.url)} modifiers={[fillMaxSize()]}>
      <Box modifiers={[fillMaxSize(), cornerRadius(28), background(fill), padding(14, 14, 14, 14)]}>
        <Column modifiers={[fillMaxWidth()]}>
          <Text color={ink} maxLines={1} style={{ fontFamily: "Geist-Medium", fontSize: 13 }}>Sắp thi</Text>
          <Text color={c.ink} maxLines={2} modifiers={[padding(0, 2, 0, 0)]} style={{ fontFamily: "Geist-SemiBold", fontSize: 17, fontWeight: "bold" }}>{e.title}</Text>
        </Column>
        <Box contentAlignment="bottomStart" modifiers={[fillMaxSize()]}>
          {/* On the fill, so on a short cell a long title goes under the number and never through it. */}
          <Column modifiers={[fillMaxWidth(), background(fill)]}>
            <Text color={c.ink} maxLines={1} style={{ fontFamily: "Geist-SemiBold", fontSize: 28, fontWeight: "bold" }}>{e.n}</Text>
            <Text color={ink} maxLines={1} style={{ fontFamily: "Geist-Medium", fontSize: 13 }}>{e.unit}</Text>
            {today ? null : <Text color={ink} maxLines={2} style={{ fontFamily: "Geist-Medium", fontSize: 13 }}>{e.small}</Text>}
          </Column>
        </Box>
      </Box>
    </Button>
  );
}

export default createWidget<WidgetData>("ZenExam", ZenExam, SAMPLE);
