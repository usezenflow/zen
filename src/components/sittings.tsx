import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/art";
import { Grp } from "@/components/detail-meta";
import { hhmm } from "@/components/cal";
import { DateChip, TimeChip } from "@/components/pick";
import { Tap } from "@/components/tap";
import { t } from "@/lib/i18n";
import { ff, useTheme } from "@/lib/theme";
import { day, endAt, when } from "@/lib/when";
import type { Task } from "@/lib/types";

const nextQuarter = () => Math.ceil(Date.now() / 900_000) * 900_000;
const sameDay = (ts: number, d: Date) => { const n = new Date(ts); n.setFullYear(d.getFullYear(), d.getMonth(), d.getDate()); return n.getTime(); };

/** views.html "Các buổi": one .grp with a row per sitting (a 26 ring, done = filled ok with a check, its day and times, its state at the right), then "Thêm buổi" muted with a plus.
 *  A lone sitting is the task itself: no row for it, only the add. Each open chip drops its picker; closing it saves once. */
export const SittingList = memo(function SittingList({ sits, me, canDrop, canAdd, onTime, onDrop, onAdd, onSettle }: {
  sits: Task[]; me?: string; canDrop: boolean; canAdd: boolean;
  onTime: (id: string, s: number, m: number) => void; onDrop: (id: string) => void; onAdd: () => void; onSettle: () => void;
}) {
  const th = useTheme();
  const next = sits.find((k) => !k.doneAt); // the first open one is "Sắp tới"
  const lastOpen = sits.filter((k) => !k.doneAt).pop();
  const add = canAdd ? (
    <Tap onPress={onAdd} accessibilityRole="button" accessibilityLabel={t("addSit")} style={s.row}>
      <View style={s.ic}><Icon name="plus" size={20} color={th.muted} w={2} /></View>
      <Text style={[s.lt, { color: th.muted }]}>{t("addSit")}</Text>
    </Tap>
  ) : null;
  if (sits.length <= 1) return add ? <View style={s.lone}><Grp noIco>{add}</Grp></View> : <View />; // no header above it: the gap the next group keeps from it
  return (
    <View>
      <Text style={[s.h, { color: th.muted }]}>{t("sittings")}</Text>
      <Grp noIco>
        {sits.map((k) => (
          <SittingRow key={k.id} k={k} next={k.id === next?.id} canDrop={canDrop} onTime={onTime} onDrop={onDrop} onSettle={onSettle} />
        ))}
        {add}
        {canDrop && lastOpen && (
          <Tap onPress={() => onDrop(lastOpen.id)} accessibilityRole="button" accessibilityLabel={t("enoughT")} style={s.row}>
            <View style={s.ic}><Icon name="check" size={20} color={th.ink} w={2} /></View>
            <Text style={[s.lt, { color: th.ink }]}>{t("enoughT")}</Text>
          </Tap>
        )}
      </Grp>
    </View>
  );
});

/** The ring: an open sitting is a 1.5 line circle; a done one is filled ok, its check in the ground colour. */
function Chk({ done }: { done: boolean }) {
  const th = useTheme();
  return done ? (
    <View style={[s.chk, { backgroundColor: th.ok }]}><Icon name="check" size={16} color={th.bg} w={2.4} /></View>
  ) : (
    <View style={[s.chk, { borderColor: th.line }]} />
  );
}

/** Exam prep (views.html .path under "Ôn thi"): each prep a row with its kind dot, its title and when. A tap opens it. */
export const PrepList = memo(function PrepList({ preps, now, onOpen }: { preps: Task[]; now: number; onOpen: (x: Task) => void }) {
  const th = useTheme();
  return (
    <View>
      <Text style={[s.h, { color: th.muted }]}>{`${t("gotExamPrep")} · ${t("sittingCount", { n: preps.length })}`}</Text>
      <Grp noIco>
        {preps.map((x) => (
          <Tap key={x.id} onPress={() => onOpen(x)} accessibilityRole="button" accessibilityLabel={x.title} style={s.row}>
            <View style={s.ic}><View style={[s.kind, { backgroundColor: th.hue.exam_prep }, th.dark && { shadowColor: th.hue.exam_prep, shadowOpacity: 1, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } }]} /></View>
            <View style={s.txt}>
              <Text style={[s.lt, { color: th.ink }]} numberOfLines={1}>{x.title}</Text>
              <Text style={[s.ls, { color: th.muted }]} numberOfLines={1}>{x.start !== undefined ? when(x.start, now) : ""}</Text>
            </View>
          </Tap>
        ))}
      </Grp>
    </View>
  );
});

const LENS = [15, 30, 45, 60, 90, 120]; // the end chip's presets, as in the detail's time line
const clock = (base: number, d: Date) => { const n = new Date(base); n.setHours(d.getHours(), d.getMinutes(), 0, 0); return n.getTime(); };

// One sitting: a done one is read-only (its day and times, "Xong"); an open one carries the same chips as the detail's time line.
// Each chip drops its picker; closing one saves once. The next open one says "Sắp tới"; an open one takes the drop when there are two or more.
const SittingRow = memo(function SittingRow({ k, next, canDrop, onTime, onDrop, onSettle }: {
  k: Task; next: boolean; canDrop: boolean;
  onTime: (id: string, s: number, m: number) => void; onDrop: (id: string) => void; onSettle: () => void;
}) {
  const th = useTheme();
  const done = !!k.doneAt;
  const placed = k.start !== undefined;
  const start = k.start ?? nextQuarter();
  const len = placed && k.end !== undefined ? Math.max(15, Math.round((k.end - k.start!) / 60_000)) : k.effort || 30;
  const end = start + len * 60_000;
  if (done || !placed) {
    const m = { color: th.muted };
    return (
      <View style={s.row}>
        <Chk done={done} />
        <View style={s.txt}>
          <Text style={[s.lt, m]} numberOfLines={1}>{placed ? day(start, 0) : t("sitNoTime")}</Text>
          {placed && <Text style={[s.ls, m]}>{`${hhmm(start)} – ${hhmm(end)}`}</Text>}
        </View>
        {done && <Text style={[s.v, m]}>{t("markDone")}</Text>}
        {!done && canDrop ? <Drop id={k.id} onDrop={onDrop} /> : null}
      </View>
    );
  }
  return (
    <View style={s.row}>
      <Chk done={false} />
      {/* currents-views "Các buổi": the day as the row's title, the times muted under it; each part is a tap that drops its picker */}
      <View style={s.txt}>
        <DateChip look="title" value={start} past side="left" onChange={(d) => onTime(k.id, sameDay(start, d), len)} onClose={onSettle} />
        <View style={s.times}>
          <TimeChip look="sub" value={start} past onChange={(d) => onTime(k.id, clock(start, d), len)} onClose={onSettle} />
          <Text style={[s.ls, s.dash, { color: th.muted }]}>–</Text>
          <TimeChip look="sub" value={end} past onChange={(d) => onTime(k.id, start, Math.max(15, Math.round((endAt(start, end, d) - start) / 60_000)))} onClose={onSettle}
            presets={LENS.map((m) => ({ label: hhmm(start + m * 60_000), at: new Date(start + m * 60_000), on: m === len }))} />
        </View>
      </View>
      {canDrop ? <Drop id={k.id} onDrop={onDrop} /> : null}
    </View>
  );
});

function Drop({ id, onDrop }: { id: string; onDrop: (id: string) => void }) {
  const th = useTheme();
  return (
    <Tap onPress={() => onDrop(id)} accessibilityRole="button" accessibilityLabel={t("dropSit")} style={s.x}>
      <Icon name="x" size={20} color={th.muted} w={2} />
    </Tap>
  );
}

const s = StyleSheet.create({
  lone: { marginTop: 14 },
  h: { marginTop: 22, marginHorizontal: 4, marginBottom: 8, fontSize: 14, lineHeight: 20, fontFamily: ff() }, // .grp-h
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingVertical: 10, paddingHorizontal: 16 }, // .rw.noico
  ic: { width: 26, alignItems: "center", justifyContent: "center" },
  chk: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, alignItems: "center", justifyContent: "center" }, // .chk: a 1.5 ring
  txt: { flex: 1, minWidth: 0 },
  lt: { fontFamily: ff(), fontSize: 17, lineHeight: 22 }, // .rw .lbl
  ls: { marginTop: 1, fontFamily: ff(), fontSize: 14, lineHeight: 18 }, // .rw .lbl small
  v: { fontFamily: ff(), fontSize: 16, lineHeight: 20 }, // .rw .v, muted; ink and strong for the next one
  times: { marginTop: 2, flexDirection: "row", alignItems: "center", gap: 4 }, // "14:30 – 16:30", each time its own tap
  dash: { marginTop: 0 },
  kind: { width: 7, height: 7, borderRadius: 4 }, // .kind dot
  x: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: -12 },
});
