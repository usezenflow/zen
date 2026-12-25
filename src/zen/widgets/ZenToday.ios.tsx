import {
  Button, Circle, HStack, Image, Link, Rectangle, Spacer, Text, VStack, ZStack,
} from "@expo/ui/swift-ui";
import {
  accessibilityHidden, accessibilityLabel, aspectRatio, background, buttonStyle, clipShape, containerBackground, font, foregroundStyle, frame, kerning,
  lineHeight, lineLimit, minimumScaleFactor, monospacedDigit, padding, resizable, strikethrough, strokeBorder, truncationMode, widgetURL,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

import type { WidgetData, WRow } from "./data";

// Medium: next on its kind fill at the left, the rest of today on the right.
const ZenToday = (p0: WidgetData, env: WidgetEnvironment) => {
  "widget";
  const p = p0 ?? ({ rows: [], ahead: [], more: [], ticked: [], count: "", aheadHead: "", aheadCount: "", doneCount: "", dayName: "", home: "zen:///", listen: "zen:///?listen=1" } as unknown as WidgetData);
  const rows0 = p.rows ?? [], ahead0 = p.ahead ?? [], more0 = p.more ?? [], ticked0 = p.ticked ?? [];
  const dark = env.colorScheme === "dark";
  const full = (env.widgetRenderingMode ?? "fullColor") === "fullColor";
  // core/palette.ts UI tokens, copied: a widget component cannot import.
  const c = dark
    ? { bg: "#141413", ink: "#ECEBE7", muted: "#A6A39C", line: "#343330", card: "#252422", ok: "#A5F0A9" }
    : { bg: "#F5F3EE", ink: "#1C1B19", muted: "#66625A", line: "#E4E2DD", card: "#FFFEFB", ok: "#1F6B2E" };
  // The app's badge per kind (components/ui/type-badge.tsx): fill and ink from core/palette.ts, glyph, name read aloud.
  const fills: Record<string, string[]> = dark
    ? { lec: ["#2B404D", "#A8D5F0"], asg: ["#40394D", "#D3C6F0"], exam: ["#4E372A", "#F7C0A2"], study: ["#2E4332", "#B0DAB8"], task: ["#483B20", "#E6CA91"], dnd: ["#3F3D37", "#D1CDC3"], hol: ["#4E3639", "#F5BDC4"] }
    : { lec: ["#C9E2F2", "#295269"], asg: ["#E1D9F2", "#524569"], exam: ["#F5D7C7", "#6D4025"], study: ["#CCE6D0", "#32573A"], task: ["#EDDCB9", "#61481B"], dnd: ["#E0DED7", "#504D44"], hol: ["#F4D5D9", "#6C3E45"] };
  const glyphs = { lec: "book.closed", asg: "doc.text", exam: "graduationcap", study: "pencil", task: "checklist", dnd: "minus.circle", hol: "sun.max" } as const;
  const names = { lec: "Lịch học", asg: "Hạn", exam: "Kỳ thi", study: "Ôn bài", task: "Việc riêng", dnd: "Giờ bận", hol: "Cả ngày" };
  const f = (size: number, w: "Regular" | "Medium" | "SemiBold") => font({ family: `Geist-${w}`, size });

  // Hairline circle that ticks in place, or the kind's badge.
  const box = (r: WRow) => {
    if (!r.check) {
      const k = r.kind ?? "task", [fill, ink] = fills[k];
      return (
        <ZStack modifiers={[frame({ width: 22, height: 22 })]}>
          <Circle modifiers={[foregroundStyle(full ? fill : "clear"), frame({ width: 22, height: 22 })]} />
          <Image systemName={glyphs[k]} modifiers={[font({ size: 11, weight: "medium" }), foregroundStyle(ink), accessibilityLabel(names[k])]} />
        </ZStack>
      );
    }
    const isDone = r.done || ticked0.includes(r.id);
    return (
      <Button
        target={`done:${r.id}`}
        modifiers={[buttonStyle("plain"), accessibilityLabel(isDone ? `Đã xong ${r.title}` : `Đánh dấu xong ${r.title}`)]}
        onPress={() =>
          isDone ? undefined : {
            rows: rows0.map((x) => (x.id === r.id ? { ...x, done: true } : x)),
            ahead: ahead0.map((x) => (x.id === r.id ? { ...x, done: true } : x)),
            more: more0.map((x) => (x.id === r.id ? { ...x, done: true } : x)),
            ticked: ticked0.includes(r.id) ? ticked0 : [...ticked0, r.id],
          }
        }>
        {isDone ? (
          <ZStack modifiers={[frame({ width: 22, height: 22 })]}>
            <Circle modifiers={[foregroundStyle("clear"), frame({ width: 22, height: 22 }), strokeBorder({ content: c.muted, style: { lineWidth: 1.5 }, shape: "circle" })]} />
            <Image systemName="checkmark" modifiers={[font({ size: 11, weight: "bold" }), foregroundStyle(c.ok)]} />
          </ZStack>
        ) : (
          <Circle
            modifiers={[
              foregroundStyle("clear"), frame({ width: 22, height: 22 }),
              strokeBorder({ content: c.muted, style: { lineWidth: 1.5 }, shape: "circle" }),
            ]}
          />
        )}
      </Button>
    );
  };

  const row = (r: WRow, first: boolean) => {
    const isDone = r.done || ticked0.includes(r.id);
    return (
      <VStack key={r.id} spacing={0}>
        {first ? null : <Rectangle modifiers={[foregroundStyle(c.line), frame({ height: 1 })]} />}
        <HStack spacing={10} modifiers={[frame({ maxHeight: Infinity })]}>
          {box(r)}
          <Link destination={r.url}>
            <HStack>
              <VStack alignment="leading" spacing={0}>
                <Text
                  modifiers={[
                    f(14, "Medium"), foregroundStyle(isDone ? c.muted : c.ink), lineHeight(17), lineLimit(1), truncationMode("tail"),
                    strikethrough({ isActive: isDone, pattern: "solid", color: c.muted }),
                  ]}>
                  {r.title}
                </Text>
                <Text modifiers={[f(12, "Medium"), foregroundStyle(c.muted), lineHeight(15), lineLimit(1), monospacedDigit()]}>{r.time}</Text>
              </VStack>
              <Spacer minLength={0} />
            </HStack>
          </Link>
        </HStack>
      </VStack>
    );
  };

  const ink = (line: string, sub: string) => (
    <VStack alignment="leading" spacing={0} modifiers={[padding({ vertical: 10, horizontal: 12 }), frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: "bottomLeading" })]}>
      <Image assetName={dark ? "zen_logo_dark" : "zen_logo"} modifiers={[resizable(), aspectRatio({ contentMode: "fit" }), frame({ width: 22.5, height: 22.5 })]} />
      <Spacer minLength={0} />
      <Text modifiers={[f(17, "SemiBold"), kerning(-0.2), foregroundStyle(c.ink), lineHeight(21)]}>{line}</Text>
      {sub ? <Text modifiers={[f(13, "Regular"), foregroundStyle(c.muted), lineLimit(1), padding({ top: 2 })]}>{sub}</Text> : null}
    </VStack>
  );

  const card = [clipShape("roundedRectangle", 18)];
  const tile = (kind: keyof typeof glyphs, url: string, lab: string, title: string, big: string, small: string) => {
    const [fill, kindInk] = fills[kind];
    return (
      <Link destination={url}>
        <VStack
          alignment="leading"
          spacing={0}
          modifiers={[padding({ vertical: 10, horizontal: 12 }), frame({ maxHeight: Infinity, alignment: "topLeading" }), frame({ width: 122, alignment: "leading" }), background(full ? fill : "clear"), ...card]}>
          <HStack spacing={6}>
            <Image systemName={glyphs[kind]} modifiers={[font({ size: 13, weight: "medium" }), foregroundStyle(kindInk), accessibilityLabel(names[kind])]} />
            <Text modifiers={[f(13, "Medium"), foregroundStyle(kindInk), lineHeight(16), lineLimit(1), monospacedDigit()]}>{lab}</Text>
          </HStack>
          <Text modifiers={[f(16, "SemiBold"), foregroundStyle(c.ink), kerning(-0.2), lineHeight(20), lineLimit(2), truncationMode("tail"), padding({ top: 2 })]}>{title}</Text>
          <Spacer minLength={0} />
          <Text modifiers={[f(24, "SemiBold"), kerning(-0.4), foregroundStyle(c.ink), lineHeight(26), lineLimit(1), minimumScaleFactor(0.6)]}>{big}</Text>
          <Text modifiers={[f(13, "Medium"), foregroundStyle(kindInk), lineHeight(16), lineLimit(1), minimumScaleFactor(0.8)]}>{small}</Text>
        </VStack>
      </Link>
    );
  };

  const n = p.next, ex = p.exam;
  const empty = !n; // rows may still hold an all-day event
  const later = !rows0.length;
  const list = [...(later ? ahead0 : rows0), ...more0].slice(0, 3);
  const TRY = ["Mai 9 giờ ôn Giải tích", "T6 nộp báo cáo nhóm", "Tối nào cũng đọc sách"].slice(list.length);
  const head = !later ? ["Tiếp theo", p.count ?? ""] : p.aheadHead ? [p.aheadHead, p.aheadCount ?? ""] : ["Thử nói", ""];

  return (
    <HStack spacing={14} modifiers={[padding({ vertical: 11, horizontal: 14 }), frame({ maxWidth: Infinity, maxHeight: Infinity }), containerBackground(c.bg, "widget"), widgetURL(p.home || "zen:///")]}>
      {n ? tile(n.kind ?? "task", n.url, n.at, n.title, n.big, "còn lại")
        : empty && !p.doneCount && ex ? tile("exam", ex.url, "Sắp thi", ex.title, ex.n, ex.unit)
        : (
          <ZStack modifiers={[frame({ width: 122 }), frame({ maxHeight: Infinity }), background(full ? c.card : "clear"), ...card]}>
            {empty && !p.doneCount ? ink("Hôm nay\ntrống", p.dayName ?? "") : ink("Xong hết\nhôm nay", p.doneCount ?? "")}
          </ZStack>
        )}
      <VStack alignment="leading" spacing={0} modifiers={[frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: "topLeading" })]}>
        <HStack modifiers={[padding({ bottom: 2 })]}>
          <Text modifiers={[f(13, "Medium"), foregroundStyle(c.muted), lineLimit(1)]}>{head[0]}</Text>
          <Spacer />
          <Text modifiers={[f(13, "Medium"), foregroundStyle(c.muted), lineLimit(1)]}>{head[1]}</Text>
        </HStack>
        {list.map((r, i) => row(r, i === 0))}
        {TRY.map((line, i) => (
          <VStack key={line} spacing={0}>
            {i || list.length ? <Rectangle modifiers={[foregroundStyle(c.line), frame({ height: 1 })]} /> : null}
            <Link destination={p.listen || "zen:///?listen=1"}>
              <HStack spacing={10} modifiers={[frame({ maxHeight: Infinity })]}>
                <Image systemName="mic" modifiers={[font({ size: 14 }), foregroundStyle(c.muted), frame({ width: 22 }), accessibilityHidden(true)]} />
                <Text modifiers={[f(13, "Medium"), foregroundStyle(c.ink), lineHeight(16), lineLimit(2)]}>{`“${line}”`}</Text>
                <Spacer minLength={0} />
              </HStack>
            </Link>
          </VStack>
        ))}
      </VStack>
    </HStack>
  );
};

const SAMPLE: WidgetData = {
  weekday: "T2", date: "16/11", short: "T2 16", summary: "5 việc, 1 buổi học", count: "5 việc",
  next: {
    id: "s1", title: "Ôn Giải tích", type: "plan", kind: "study", label: "Tiếp theo", big: "10p", small: "đến 14:30", mins: "10′", at: "14:30",
    fill: 0.35, rect: "14:30, còn 10p", left: "còn 10p", url: "zen:///task/s1",
  },
  rows: [
    { id: "s2", title: "Báo cáo nhóm", type: "clay", kind: "asg", time: "16:00", check: true, done: false, url: "zen:///task/s2" },
    { id: "s3", title: "Cơ sở dữ liệu", type: "lecture", kind: "lec", time: "17:30", check: false, done: false, url: "zen:///task/s3" },
    { id: "s4", title: "Ăn tối với Minh", type: "busy", kind: "task", time: "19:00", check: false, done: false, url: "zen:///task/s4" },
  ],
  doneLabel: "Xong (2)", tomorrow: "Mai: Cấu trúc dữ liệu 07:00",
  ahead: [], more: [], aheadHead: "", aheadCount: "", doneCount: "", dayName: "T2 16",
  art: "",
  ticked: [], home: "zen:///", listen: "zen:///?listen=1",
};

export default createWidget<WidgetData>("ZenToday", ZenToday, SAMPLE);
