import { Box, Button, Column, Image, LinearProgressIndicator, Row, Spacer, Text } from "@expo/ui/jetpack-compose";
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, padding, size, width } from "@expo/ui/jetpack-compose/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";
import type { WidgetData } from "./data";

// Small: the next thing on its kind fill, with the time left as a number and a bar.
// The widget runtime sees nothing at module scope, so tokens and helpers live inside the function.
// Glance has no custom fonts: patches/expo-widgets draws text that names a font from assets/fonts as an image (with-widget-fonts.js ships them).
function ZenNext(p0: WidgetData, env: WidgetEnvironment) {
  "widget";
  const base = p0 ?? ({ short: "", home: "zen:///", tomorrow: "" } as WidgetData);
  const now = Date.now(), due = (base.tl ?? []).reduce<NonNullable<WidgetData["tl"]>[number] | undefined>((a, x) => (x.at <= now ? x : a), undefined);
  const p: WidgetData = due ? { ...base, ...due.p } : base;
  const dark = env.colorScheme === "dark";
  // core/palette.ts tokens; copied because the widget bundle cannot import it (build.test.ts keeps the copies equal).
  const c = dark
    ? { bg: "#141413", ink: "#ECEBE7", muted: "#A6A39C", chip: "#252422", card: "#252422" }
    : { bg: "#F5F3EE", ink: "#1C1B19", muted: "#66625A", chip: "#ECE9E1", card: "#FFFEFB" };
  // Kind fill and ink, as TypeBadge draws them.
  const kinds: Record<string, string[]> = dark
    ? { lec: ["#2B404D", "#A8D5F0"], asg: ["#40394D", "#D3C6F0"], exam: ["#4E372A", "#F7C0A2"], study: ["#2E4332", "#B0DAB8"], task: ["#483B20", "#E6CA91"], dnd: ["#3F3D37", "#D1CDC3"], hol: ["#4E3639", "#F5BDC4"] }
    : { lec: ["#C9E2F2", "#295269"], asg: ["#E1D9F2", "#524569"], exam: ["#F5D7C7", "#6D4025"], study: ["#CCE6D0", "#32573A"], task: ["#EDDCB9", "#61481B"], dnd: ["#E0DED7", "#504D44"], hol: ["#F4D5D9", "#6C3E45"] };
  // The app's kind icons (Icons.tsx) in boxes, no drawable ships for them: [left, top, width, height, radius, 1 ink or 0 knocked out] on 14 dp.
  const shapes: Record<string, number[][]> = {
    lec: [[1, 2.5, 6.6, 9.5, 1.2, 1], [2.3, 3.8, 4, 6.9, 0, 0], [6.4, 2.5, 6.6, 9.5, 1.2, 1], [7.7, 3.8, 4, 6.9, 0, 0]],
    asg: [[2.5, 1, 9, 12, 1.5, 1], [3.8, 2.3, 6.4, 9.4, 0.5, 0], [5, 5, 4, 1.2, 0, 1], [5, 8, 4, 1.2, 0, 1]],
    exam: [[4, 2.8, 6, 1.4, 0.7, 1], [0.5, 4, 13, 2.4, 1, 1], [3.5, 6.4, 7, 4.6, 1.5, 1], [12, 6, 1.2, 5, 0, 1]],
    study: [[5, 0.5, 4, 2, 1, 1], [5, 3.2, 4, 6, 0, 1], [5.8, 9.2, 2.4, 1.8, 0, 1], [6.4, 11, 1.2, 2, 0, 1]],
    task: [[1, 1.5, 2.8, 2.8, 0.6, 1], [5.5, 2.2, 7.5, 1.4, 0, 1], [1, 5.6, 2.8, 2.8, 0.6, 1], [5.5, 6.3, 7.5, 1.4, 0, 1], [1, 9.7, 2.8, 2.8, 0.6, 1], [5.5, 10.4, 7.5, 1.4, 0, 1]],
    dnd: [[1, 1, 12, 12, 6, 1], [2.4, 2.4, 9.2, 9.2, 4.6, 0], [4.2, 6.3, 5.6, 1.4, 0, 1]],
    hol: [[4, 4, 6, 6, 3, 1], [5.3, 5.3, 3.4, 3.4, 1.7, 0], [6.4, 0.8, 1.2, 2, 0, 1], [6.4, 11.2, 1.2, 2, 0, 1], [0.8, 6.4, 2, 1.2, 0, 1], [11.2, 6.4, 2, 1.2, 0, 1]],
  };
  const glyph = (kind: string) => (
    <Box modifiers={[size(14, 14)]}>
      {shapes[kind].map((s, i) => (
        <Box key={i} modifiers={[padding(s[0], s[1], 0, 0)]}><Box modifiers={[size(s[2], s[3]), cornerRadius(s[4]), background(kinds[kind][s[5]])]} /></Box>
      ))}
    </Box>
  );
  const tap = (target: string) => ({ target }) as object;
  const n = p.next;
  if (!n) {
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
            <Column>
              <Text color={c.ink} maxLines={2} style={{ fontFamily: "Geist-SemiBold", fontSize: 20, fontWeight: "bold" }}>{"Xong hết\nhôm nay"}</Text>
              {p.tomorrow ? <Text color={c.muted} maxLines={2} modifiers={[padding(0, 4, 0, 0)]} style={{ fontFamily: "Geist-Medium", fontSize: 13 }}>{p.tomorrow}</Text> : null}
            </Column>
          </Box>
        </Box>
      </Button>
    );
  }
  const kind = n.kind && kinds[n.kind] ? n.kind : "task", fill = kinds[kind][0], ink = kinds[kind][1];
  return (
    <Button {...tap(n.url)} modifiers={[fillMaxSize()]}>
      <Box modifiers={[fillMaxSize(), cornerRadius(28), background(fill), padding(14, 14, 14, 14)]}>
        <Column modifiers={[fillMaxWidth()]}>
          <Row verticalAlignment="center" modifiers={[fillMaxWidth()]}>
            {glyph(kind)}
            <Spacer modifiers={[width(6)]} />
            <Text color={ink} maxLines={1} style={{ fontFamily: "Geist-Medium", fontSize: 13 }}>{n.label}</Text>
          </Row>
          <Text color={c.ink} maxLines={2} modifiers={[padding(0, 2, 0, 0)]} style={{ fontFamily: "Geist-SemiBold", fontSize: 17, fontWeight: "bold" }}>{n.title}</Text>
        </Column>
        <Box contentAlignment="bottomStart" modifiers={[fillMaxSize()]}>
          {/* On the fill, so on a short cell a long title goes under the number and never through it. */}
          <Column modifiers={[fillMaxWidth(), background(fill)]}>
            <Text color={c.ink} maxLines={1} style={{ fontFamily: "Geist-SemiBold", fontSize: 28, fontWeight: "bold" }}>{n.big}</Text>
            <Text color={ink} maxLines={1} style={{ fontFamily: "Geist-Medium", fontSize: 13 }}>{n.small}</Text>
            <Spacer modifiers={[height(6)]} />
            <LinearProgressIndicator progress={Math.max(0, Math.min(1, n.fill))} color={ink} trackColor={dark ? c.bg : c.card} modifiers={[fillMaxWidth(), height(6), cornerRadius(3)]} />
          </Column>
        </Box>
      </Box>
    </Button>
  );
}

// Mockup copy, shown until the app's first updateSnapshot. Shared by the other Android widgets.
export const SAMPLE: WidgetData = {
  weekday: "T2", date: "16/11", short: "T2 16", summary: "5 việc, 1 buổi học", count: "5 việc",
  next: { id: "s1", title: "Ôn Giải tích", type: "plan", kind: "study", label: "Tiếp theo", big: "10p", small: "đến 14:30", mins: "10′", at: "14:30", fill: 0.35, rect: "14:30, còn 10p", left: "còn 10p", url: "zen:///" },
  rows: [
    { id: "s2", title: "Báo cáo nhóm", type: "clay", kind: "asg", time: "16:00", check: false, done: false, url: "zen:///" },
    { id: "s3", title: "Cơ sở dữ liệu", type: "lecture", kind: "lec", time: "17:30", check: false, done: false, url: "zen:///" },
    { id: "s4", title: "Ăn tối với Minh", type: "busy", kind: "task", time: "19:00", check: false, done: false, url: "zen:///" },
  ],
  doneLabel: "Xong (2)", tomorrow: "Mai: Cấu trúc dữ liệu 07:00",
  ahead: [], more: [], aheadHead: "", aheadCount: "", doneCount: "", dayName: "T2 16",
  exam: { id: "s6", title: "Giải tích 2", big: "11 ngày", small: "T6 27/11 08:00", fill: 0.6, inline: "Thi GT2 còn 11 ngày", n: "11", unit: "ngày nữa", url: "zen:///" },
  art: "",
  ticked: [], home: "zen:///", listen: "zen:///?listen=1",
};

export default createWidget<WidgetData>("ZenNext", ZenNext, SAMPLE);
