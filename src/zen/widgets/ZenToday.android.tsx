import { Box, Button, Column, Image, Row, Spacer, Text } from "@expo/ui/jetpack-compose";
import { background, cornerRadius, fillMaxHeight, fillMaxSize, fillMaxWidth, padding, size, width } from "@expo/ui/jetpack-compose/modifiers";
import type { JSX } from "react";
import { createWidget, type WidgetEnvironment } from "expo-widgets";
import type { WidgetData, WRow } from "./data";
import { SAMPLE } from "./ZenNext.android";

// Medium: next on its kind fill at the left, the rest of today on the right, each row led by its kind glyph.
// shortcut: Android gives the layout no size, so the resized (large) widget still shows this medium layout, upgrade when expo-widgets passes the widget size in `environment`.
// Glance has no custom fonts: patches/expo-widgets draws text that names a font from assets/fonts as an image (with-widget-fonts.js ships them).
function ZenToday(p0: WidgetData, env: WidgetEnvironment) {
  "widget";
  const base = p0 ?? ({ rows: [], ahead: [], more: [], ticked: [], home: "zen:///", listen: "zen:///?listen=1" } as unknown as WidgetData);
  const now = Date.now(), due = (base.tl ?? []).reduce<NonNullable<WidgetData["tl"]>[number] | undefined>((a, x) => (x.at <= now ? x : a), undefined);
  const p: WidgetData = due ? { ...base, ...due.p } : base;
  const rows0 = p.rows ?? [], ahead0 = p.ahead ?? [], more0 = p.more ?? [], ticked0 = p.ticked ?? [];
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
  const done = (r: WRow) => r.done || ticked0.includes(r.id);
  const tick = (id: string) => () => ({
    rows: rows0.map((r) => (r.id === id ? { ...r, done: true } : r)),
    ahead: ahead0.map((r) => (r.id === id ? { ...r, done: true } : r)),
    more: more0.map((r) => (r.id === id ? { ...r, done: true } : r)),
    ticked: ticked0.includes(id) ? ticked0 : [...ticked0, id],
  });
  const kindOf = (k?: string) => (k && kinds[k] ? k : "task");
  const lead = (r: WRow) => {
    if (done(r)) {
      return (
        <Box contentAlignment="center" modifiers={[size(24, 24), cornerRadius(12), background(c.chip)]}>
          <Text color={dark ? "#A5F0A9" : "#1F6B2E"} maxLines={1} style={{ fontSize: 14, fontWeight: "bold" }}>✓</Text>
        </Box>
      );
    }
    if (!r.check) {
      return <Box contentAlignment="center" modifiers={[size(24, 24), cornerRadius(12), background(kinds[kindOf(r.kind)][0])]}>{glyph(kindOf(r.kind))}</Box>;
    }
    return (
      <Button {...tap(`done:${r.id}`)} onClick={tick(r.id)} modifiers={[size(24, 38)]}>
        <Box modifiers={[size(24, 24), cornerRadius(12), background(c.muted), padding(1.6, 1.6, 1.6, 1.6)]}>
          <Box modifiers={[fillMaxSize(), cornerRadius(10.2), background(c.bg)]} />
        </Box>
      </Button>
    );
  };
  // The time goes under the title, so the title keeps the row's width; the row takes its text's height, whatever the font scale.
  const row = (r: WRow) => (
    <Row key={r.id} verticalAlignment="center" modifiers={[fillMaxWidth(), padding(0, 4, 0, 0)]}>
      {lead(r)}
      <Spacer modifiers={[width(8)]} />
      <Button {...tap(r.url)} modifiers={[fillMaxWidth()]}>
        <Column modifiers={[fillMaxWidth()]}>
          <Text color={done(r) ? c.muted : c.ink} maxLines={1} style={{ fontFamily: "Geist-Medium", fontSize: 15, textDecoration: done(r) ? "lineThrough" : "none" }}>{r.title}</Text>
          <Text color={c.muted} maxLines={1} style={{ fontFamily: "Geist-Medium", fontSize: 13 }}>{r.time}</Text>
        </Column>
      </Button>
    </Row>
  );

  const card = (kind: string, lab: string, title: string, big: string, small: string) => {
    const fill = kinds[kind][0], ink = kinds[kind][1];
    return (
      <Box modifiers={[fillMaxSize(), cornerRadius(16), background(fill), padding(12, 12, 12, 12)]}>
        <Column modifiers={[fillMaxWidth()]}>
          <Row verticalAlignment="center" modifiers={[fillMaxWidth()]}>
            {glyph(kind)}
            <Spacer modifiers={[width(6)]} />
            <Text color={ink} maxLines={1} style={{ fontFamily: "Geist-Medium", fontSize: 13 }}>{lab}</Text>
          </Row>
          <Text color={c.ink} maxLines={2} modifiers={[padding(0, 2, 0, 0)]} style={{ fontFamily: "Geist-SemiBold", fontSize: 16, fontWeight: "bold" }}>{title}</Text>
        </Column>
        <Box contentAlignment="bottomStart" modifiers={[fillMaxSize()]}>
          {/* On the fill, so on a short cell a long title goes under the number and never through it. */}
          <Column modifiers={[fillMaxWidth(), background(fill)]}>
            <Text color={c.ink} maxLines={1} style={{ fontFamily: "Geist-SemiBold", fontSize: 24, fontWeight: "bold" }}>{big}</Text>
            <Text color={ink} maxLines={1} style={{ fontFamily: "Geist-Medium", fontSize: 13 }}>{small}</Text>
          </Column>
        </Box>
      </Box>
    );
  };
  const at = (left: number, top: number, child: JSX.Element) => (
    <Box modifiers={[fillMaxSize(), padding(left, top, 0, 0)]}>{child}</Box>
  );
  const mic = (fg: string, bg: string) => (
    <Box modifiers={[size(18.3, 18.3)]}>
      {at(3.5, 2.75, (
        <Box modifiers={[size(11.3, 11.3), cornerRadius(5.65), background(fg), padding(1.37, 1.37, 1.37, 1.37)]}>
          <Box modifiers={[fillMaxSize(), cornerRadius(4.3), background(bg)]} />
        </Box>
      ))}
      {at(3.5, 2.75, <Box modifiers={[size(11.3, 5.65), background(bg)]} />)}
      {at(6.17, 1.6, (
        <Box modifiers={[size(5.96, 9.78), cornerRadius(2.98), background(fg), padding(1.37, 1.37, 1.37, 1.37)]}>
          <Box modifiers={[fillMaxSize(), cornerRadius(1.6), background(bg)]} />
        </Box>
      ))}
      {at(8.48, 13.4, <Box modifiers={[size(1.37, 2.67), background(fg)]} />)}
    </Box>
  );
  const ink = (line: string, sub: string) => (
    <Box modifiers={[fillMaxSize(), cornerRadius(16), background(c.card), padding(12, 12, 12, 12)]}>
      <Image source={{ uri: dark ? "zen_logo_dark" : "zen_logo" }} contentScale="fit" contentDescription={null} modifiers={[size(24, 24)]} />
      <Box contentAlignment="bottomStart" modifiers={[fillMaxSize()]}>
        <Column>
          <Text color={c.ink} maxLines={2} style={{ fontFamily: "Geist-SemiBold", fontSize: 16, fontWeight: "bold" }}>{line}</Text>
          {sub ? <Text color={c.muted} maxLines={1} style={{ fontFamily: "Geist-Medium", fontSize: 13 }}>{sub}</Text> : null}
        </Column>
      </Box>
    </Box>
  );

  const n = p.next, ex = p.exam;
  const empty = !n; // rows may still hold an all-day event
  const later = !rows0.length;
  const rows = [...(later ? ahead0 : rows0), ...more0].slice(0, 3);
  const free = empty && !p.doneCount;
  const TRY = ["Mai 9 giờ ôn Giải tích", "T6 nộp báo cáo nhóm", "Tối nào cũng đọc sách"].slice(rows.length);
  const head = !later ? ["Tiếp theo", p.count ?? ""] : p.aheadHead ? [p.aheadHead, p.aheadCount ?? ""] : ["Thử nói", ""];
  return (
    <Box modifiers={[fillMaxSize(), cornerRadius(28), background(c.bg), padding(12, 12, 12, 12)]}>
      <Row modifiers={[fillMaxSize()]}>
        <Button {...tap(n ? n.url : free && ex ? ex.url : p.home || "zen:///")} modifiers={[width(118), fillMaxHeight()]}>
          {n ? card(kindOf(n.kind), n.at, n.title, n.big, "còn lại")
            : free && ex ? card("exam", "Sắp thi", ex.title, ex.big, ex.small)
            : free ? ink("Hôm nay\ntrống", p.dayName ?? "")
            : ink("Xong hết\nhôm nay", p.doneCount ?? "")}
        </Button>
        <Spacer modifiers={[width(14)]} />
        <Column modifiers={[fillMaxSize(), padding(0, 4, 0, 0)]}>
          <Button {...tap(p.home || "zen:///")} modifiers={[fillMaxWidth()]}>
            <Row modifiers={[fillMaxWidth()]}>
              <Text color={c.muted} maxLines={1} style={{ fontFamily: "Geist-Medium", fontSize: 13 }}>{head[0]}</Text>
              <Box contentAlignment="centerEnd" modifiers={[fillMaxWidth()]}>
                <Text color={c.muted} maxLines={1} style={{ fontFamily: "Geist-Medium", fontSize: 13 }}>{head[1]}</Text>
              </Box>
            </Row>
          </Button>

          {rows.map(row)}
          {TRY.map((line) => (
            <Button key={line} {...tap(p.listen || "zen:///?listen=1")} modifiers={[fillMaxWidth()]}>
              <Row verticalAlignment="center" modifiers={[fillMaxWidth(), padding(0, 8, 0, 0)]}>
                <Box contentAlignment="center" modifiers={[size(24, 24), cornerRadius(12), background(c.chip)]}>{mic(c.muted, c.chip)}</Box>
                <Spacer modifiers={[width(8)]} />
                <Text color={c.ink} maxLines={2} style={{ fontFamily: "Geist-Medium", fontSize: 15 }}>{`“${line}”`}</Text>
              </Row>
            </Button>
          ))}
        </Column>
      </Row>
    </Box>
  );
}

export default createWidget<WidgetData>("ZenToday", ZenToday, SAMPLE);
