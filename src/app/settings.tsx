import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Children, cloneElement, isValidElement, useCallback, useEffect, useState, type ReactElement, type ReactNode } from "react";
import * as Haptics from "expo-haptics";
import { Alert, Appearance, Dimensions, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { Icon, type IconName } from "@/components/art";
import { Current } from "@/components/current";
import { Chevron } from "@/components/day";
import { fadeIn, fadeOut, glide, Tap } from "@/components/tap";
import { ConnectForm, type Res } from "@/components/settings-connect";
import { Toast } from "@/components/toast";
import { loadCreds, owed } from "@/lib/dlu";
import { t } from "@/lib/i18n";
import * as stats from "@/lib/stats";
import { allTasks, exportAll, importAll, kvGet, kvSet, resetAll } from "@/lib/store";
import { loadAreas, loadZenModes, saveAreas, saveZenModes } from "@/lib/areas-store";
import { DEFAULT_AREAS, WORDS_MAX, addWord, areaShare, ownerOf, weekCount, type Area } from "@/lib/area";
import type { Task } from "@/lib/types";
import { ZEN_RULES, type ZenMode, type ZenRule } from "@/planner/zen";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { ask, disconnect, getFeeRows, getMarks, kvStorage, loginError, onQueue, partStates, partTimes, syncNow, syncStatus, vnd, type Login, type Part, type PartState } from "@/lib/sync";
import { hasLms, hasPortal } from "@/lib/dlu/creds";
import { useTheme, font, space, ff, fd, track } from "@/lib/theme";
import { Sweep, useSweep } from "@/components/sweep";
import { when } from "@/lib/when";
import { LogoState } from "@/components/logostate";
import { ResetDialog, UpdateDialog, type Dlg } from "@/components/update";
import { buildHash, checkUpdate, installed, notes, useDownload } from "@/lib/update";
import type { Update } from "@/lib/update-version";

type Mode = "system" | "light" | "dark";
type Src = "portal" | "lms";

// Grouped lists (.grp): a raised card on a hairline; rows get a hairline between them (`sep`), not around them.
function Grp({ children }: { children: ReactNode }) {
  const th = useTheme();
  const rows = Children.toArray(children).map((r, i) => (isValidElement(r) ? cloneElement(r as ReactElement<{ sep?: boolean }>, { sep: i > 0 }) : r));
  return <View style={[s.grp, { backgroundColor: th.raise, borderColor: th.line }]}>{rows}</View>;
}

/** .rw: a row in a group. Taps press with a soft fade; the hairline starts after the icon column. */
function Row({ label, right, onPress, sep, icon, color, danger, hl }: { label: string; right?: ReactNode; onPress?: () => void; sep?: boolean; icon?: IconName; color?: string; danger?: boolean; hl?: boolean }) {
  const th = useTheme();
  return (
    <Tap variant="fade" onPress={onPress} disabled={!onPress} style={[s.rw, hl && { backgroundColor: th.tint }]}>
      {sep && <View style={[s.sep, { left: icon ? 50 : 16, backgroundColor: th.line }]} />}
      {icon && <View style={s.ic}><Icon name={icon} size={20} color={danger ? th.err : th.muted} w={1.8} /></View>}
      <Text numberOfLines={1} style={[s.lbl, { color: color ?? th.ink }]}>{label}</Text>
      {right ? <View style={s.right}>{right}</View> : null}
    </Tap>
  );
}

/** .v: a row's trailing value. ok = a green dot before it, err = the problem, strong = the figure that matters. */
function Val({ children, tone }: { children: string; tone?: "ok" | "err" | "strong" }) {
  const th = useTheme();
  return (
    <View style={s.val}>
      {tone === "ok" && <View style={[s.okDot, { backgroundColor: th.ok }, th.dark && { shadowColor: th.ok, shadowOpacity: 1, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } }]} />}
      <Text style={{ fontSize: font.sub, lineHeight: 22, fontFamily: ff(tone === "err" || tone === "strong" ? "500" : "400"), color: tone === "err" ? th.err : tone === "strong" ? th.ink : th.muted }}>{children}</Text>
    </View>
  );
}

// The sync glyph turns while its part is being fetched.
const Spin = ({ color }: { color: string }) => {
  const r = useSharedValue(0);
  useEffect(() => { r.set(withRepeat(withTiming(360, { duration: 900, easing: Easing.linear }), -1)); }, [r]);
  const st = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.get().toFixed(2)}deg` }] }));
  return <Animated.View style={st}><Icon name="sync" size={14} color={color} /></Animated.View>;
};

/** Theme: the .seg with system, sun and moon. The change is revealed by a sweep from the corner. */
function ThemeSeg({ mode, onPick }: { mode: Mode; onPick: (m: Mode) => void }) {
  const th = useTheme();
  const run = useSweep();
  const opts: [Mode, IconName, string][] = [["system", "sys", t("themeSystem")], ["light", "sun", t("themeLight")], ["dark", "moon", t("themeDark")]];
  return (
    <View style={[s.seg, { backgroundColor: th.chip }]}>
      {opts.map(([m, icon, label]) => {
        const on = mode === m;
        return (
          <Tap key={m} variant="fade" accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label}
            onPress={() => (on ? onPick(m) : run(Dimensions.get("window").width, 0, () => onPick(m)))}
            style={[s.segI, on && { backgroundColor: th.dark ? "#16203a" : th.raise, borderColor: th.dark ? "#2a3a5c" : th.line }, on && !th.dark && s.segOn]}>
            <Icon name={icon} size={16} color={on ? th.ink : th.muted} w={1.8} />
            <Text style={{ fontSize: 15, lineHeight: 20, fontFamily: ff(on ? "500" : "400"), color: on ? th.ink : th.muted }}>{label}</Text>
          </Tap>
        );
      })}
    </View>
  );
}

/** −/+ target stepper: 0..100 in steps of 5. */
function Step({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const th = useTheme();
  const btn = (sym: string, to: number, label: string) => (
    <Tap onPress={() => onChange(to)} disabled={to === value} hitSlop={6} accessibilityRole="button" accessibilityLabel={label} style={s.stepB}>
      <Icon name={sym === "+" ? "plus" : "minus"} size={16} color={to === value ? th.line : th.muted} />
    </Tap>
  );
  return (
    <View style={[s.step, { borderColor: th.line }]}>
      {btn("−", Math.max(0, value - 5), "−5%")}
      <Text style={[s.stepV, { color: th.ink }]}>{value}%</Text>
      {btn("+", Math.min(100, value + 5), "+5%")}
    </View>
  );
}

/** Keyword chips: a comma, Enter or leaving the field commits the typed word; ✕ removes a chip. */
function Keywords({ area, areas, onChange }: { area: Area; areas: Area[]; onChange: (w: string[]) => void }) {
  const th = useTheme();
  const [draft, setDraft] = useState("");
  const commit = (raw: string) => {
    let words = area.words;
    for (const part of raw.split(",")) words = addWord(words, part) ?? words;
    if (words !== area.words) onChange(words);
    setDraft("");
  };
  // A comma commits the words before it; the text after it stays in the field.
  const onText = (v: string) => {
    const i = v.lastIndexOf(",");
    if (i < 0) return setDraft(v);
    commit(v.slice(0, i));
    setDraft(v.slice(i + 1));
  };
  return (
    <View style={s.kw}>
      {area.words.map((w, i) => {
        const owner = ownerOf(w, areas, area.id);
        // .chip.dup: a word another area owns keeps its chip and gets a warn ring
        return (
          <View key={`${i}-${w}`} style={[s.chip, { backgroundColor: th.chip }, owner && { borderWidth: 1.5, borderColor: th.warn }]}>
            <Text style={{ fontSize: 14, lineHeight: 20, fontFamily: ff("400"), color: th.ink }}>{w}</Text>
            <Tap onPress={() => onChange(area.words.filter((_, j) => j !== i))} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("areaRemoveWord", { w })}>
              <View style={{ opacity: 0.55 }}><Icon name="x" size={13} color={th.ink} w={2} /></View>
            </Tap>
          </View>
        );
      })}
      {area.words.length < WORDS_MAX && (
        <View style={[s.chip, s.chipAdd, { borderColor: th.line }]}>
          <Icon name="plus" size={13} color={th.muted} w={2} />
          <Text style={[s.chipIn, { opacity: 0 }]} numberOfLines={1} importantForAccessibility="no-hide-descendants">{draft || t("areaAddWord")}</Text>
          <TextInput value={draft} onChangeText={onText} onSubmitEditing={() => commit(draft)} onBlur={() => commit(draft)} blurOnSubmit={false}
            placeholder={t("areaAddWord")} placeholderTextColor={th.muted} accessibilityLabel={t("areaAddWord")} returnKeyType="done"
            style={[s.chipIn, StyleSheet.absoluteFill, { color: th.ink, left: 31, right: 12 }]} /* past the plus: 12 padding + 13 icon + 6 gap */ />
        </View>
      )}
    </View>
  );
}

// Area dots, by list position: the kinds of task the currents already colour by (no blue dot).
const DOT_HUE = ["plan", "night", "lecture", "exam", "assignment", "clay"] as const;

/** Cân bằng việc: each area a row in one group: a name and target stepper, this week's share on a bar with the target tick, keyword chips. Saves on every change. */
function Areas({ areas, tasks, now, onSave }: { areas: Area[]; tasks: Task[]; now: number; onSave: (a: Area[]) => void }) {
  const th = useTheme();
  const [name, setName] = useState("");
  const isCore = (id: string) => DEFAULT_AREAS.some((d) => d.id === id);
  const put = (id: string, patch: Partial<Area>) => onSave(areas.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const share = areaShare(tasks, areas, now);
  const add = () => {
    const n = name.trim();
    if (!n) return;
    onSave([...areas, { id: `custom-${Date.now().toString(36)}`, name: n, kinds: [], words: [] }]);
    setName("");
  };
  const remove = (a: Area) => Alert.alert(t("areaDelete"), a.name, [
    { text: t("cancel"), style: "cancel" },
    { text: t("areaDelete"), style: "destructive", onPress: () => onSave(areas.filter((x) => x.id !== a.id)) },
  ]);
  return (
    <View>
      <Text style={[s.exp, { color: th.muted }]}>{t("areaExp")}</Text>
      <View style={[s.grp, { backgroundColor: th.raise, borderColor: th.line }]}>
        {areas.map((a, i) => {
          const target = a.targetPct ?? 0, sh = share[a.id] ?? 0, dot = th.hue[DOT_HUE[i % DOT_HUE.length]];
          const over = sh > 0 && sh * 100 > target;
          // A word another area owns is the one thing to say; else over target, else the matches (or none) this week.
          const taken = a.words.find((w) => ownerOf(w, areas, a.id));
          const owner = taken ? ownerOf(taken, areas, a.id) : undefined;
          // currents-settings .share-l: "Tuần này 31%, vượt mức" / ", đang thiếu" (under half the target) on the left, "mục tiêu 25%" on the right
          const pct = Math.round(sh * 100);
          const [status, warn]: [string, boolean] = over ? [t("areaWeekOver", { p: pct }), true] : pct < target / 2 ? [t("areaWeekLow", { p: pct }), false] : [t("areaWeek", { p: pct }), false];
          return (
            <View key={a.id} style={[s.area, i > 0 && { borderTopWidth: 1, borderTopColor: th.line }]}>
              <View style={s.top}>
                <View style={[s.kindDot, { backgroundColor: dot }, th.dark && { shadowColor: dot, shadowOpacity: 1, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } }]} />
                <TextInput defaultValue={a.name} accessibilityLabel={t("areaNew")} returnKeyType="done" maxLength={40}
                  onEndEditing={(e) => { const v = e.nativeEvent.text.trim(); if (v && v !== a.name) put(a.id, { name: v }); }}
                  style={[s.name, { color: th.ink }]} />
                <Step value={target} onChange={(v) => put(a.id, { targetPct: v })} />
              </View>
              {/* currents-settings .share: 1.6% of bar per point (full near 60%), the fill in the area's colour, the 2x16 tick at the target. */}
              <View style={[s.share, { backgroundColor: th.line }]}>
                <View style={[s.fill, { width: `${Math.min(60, sh * 100) * 1.6}%`, backgroundColor: dot }, th.dark && { shadowColor: dot, shadowOpacity: 1, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } }]} />
                <View style={[s.tick, { left: `${Math.min(98, target * 1.6)}%`, backgroundColor: th.ink }]} />
              </View>
              <View style={s.shareL}>
                <Text style={{ flexShrink: 1, fontSize: 14, lineHeight: 20, fontFamily: ff(warn ? "500" : "400"), color: warn ? th.warn : th.muted }}>{status}</Text>
                <Text style={{ fontSize: 14, lineHeight: 20, fontFamily: ff("400"), color: th.muted, fontVariant: ["tabular-nums"] }}>{t("areaTarget", { p: target })}</Text>
              </View>
              <Keywords area={a} areas={areas} onChange={(words) => put(a.id, { words })} />
              {owner && <View style={s.fldE}><Icon name="alert" size={16} color={th.warn} w={2} /><Text style={{ flexShrink: 1, fontSize: 14, lineHeight: 20, fontFamily: ff("500"), color: th.warn }}>{t("areaHintOwned", { w: taken!, a: owner.name })}</Text></View>}
              {!isCore(a.id) && <Tap onPress={() => remove(a)} hitSlop={8} accessibilityRole="button" style={s.del}><Text style={{ fontSize: font.sub, lineHeight: 22, fontFamily: ff("500"), color: th.err }}>{t("areaDelete")}</Text></Tap>}
            </View>
          );
        })}
        <View style={[s.area, areas.length > 0 && { borderTopWidth: 1, borderTopColor: th.line }]}>
          <TextInput value={name} onChangeText={setName} placeholder={t("areaNew")} placeholderTextColor={th.muted} accessibilityLabel={t("areaNew")} returnKeyType="done" onSubmitEditing={add} maxLength={40}
            style={[s.field, { color: th.ink, backgroundColor: th.raise, borderColor: th.line }]} />
          <Tap onPress={add} disabled={!name.trim()} accessibilityRole="button" style={[s.addB, { borderColor: th.line, opacity: name.trim() ? 1 : 0.4 }]}>
            <Text style={{ fontSize: 15, lineHeight: 20, fontFamily: ff("500"), color: th.ink }}>{t("areaAdd")}</Text>
          </Tap>
        </View>
      </View>
    </View>
  );
}

/** Quy tắc của Zen: one group, each rule its name, one line on what it does, then Tắt / Tự động / Luôn. */
function ZenRules({ modes, onSet }: { modes: Record<ZenRule, ZenMode>; onSet: (r: ZenRule, m: ZenMode) => void }) {
  const th = useTheme();
  const label: Record<ZenRule, string> = { rest: t("zenRest"), early: t("zenEarly"), night: t("zenNight"), balance: t("zenBalance") };
  const desc: Record<ZenRule, string> = { rest: t("zenRestD"), early: t("zenEarlyD"), night: t("zenNightD"), balance: t("zenBalanceD") };
  const opts: [ZenMode, string][] = [["off", t("zenOff")], ["auto", t("zenAuto")], ["strict", t("zenStrict")]];
  // .seg .on: Tự động lights in the glow (ink in day), Luôn in warn; Tắt keeps ink.
  const onColor = (m: ZenMode) => (m === "off" ? th.ink : m === "auto" ? th.glow ?? th.ink : th.warn);
  return (
    <View>
      <Text style={[s.exp, { color: th.muted }]}>{t("zenExp")}</Text>
      <View style={[s.grp, { backgroundColor: th.raise, borderColor: th.line }]}>
        {ZEN_RULES.map((r, i) => (
          <View key={r} style={[s.rule, i > 0 && { borderTopWidth: 1, borderTopColor: th.line }]}>
            <Text style={[s.q, { color: th.ink }]}>{label[r]}</Text>
            <Text style={[s.d, { color: th.muted }]}>{desc[r]}</Text>
            <View style={[s.seg, { backgroundColor: th.chip }]}>
              {opts.map(([m, text]) => {
                const on = modes[r] === m;
                return (
                  <Tap key={m} variant="fade" accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${label[r]}: ${text}`} onPress={() => onSet(r, m)}
                    style={[s.segI, on && { backgroundColor: th.dark ? "#16203a" : th.raise, borderColor: th.dark ? "#2a3a5c" : th.line }, on && !th.dark && s.segOn]}>
                    <Text numberOfLines={1} style={{ fontSize: 15, lineHeight: 20, fontFamily: ff(on ? "500" : "400"), color: on ? onColor(m) : th.muted }}>{text}</Text>
                  </Tap>
                );
              })}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export default function Settings() {
  const th = useTheme();
  const [mode, setMode] = useState<Mode>("system");
  const [first, setFirst] = useState<"load" | "err" | null>(null); // logo.html: the first school sync, or its failure
  const [id, setId] = useState("");
  const [on, setOn] = useState<boolean>(); // undefined until the creds load: the connect form must not flash first
  const [has, setHas] = useState({ portal: false, lms: false }); // which accounts are connected
  const [bad, setBad] = useState<Login | null>(null);
  const [times, setTimes] = useState<Partial<Record<Part, number | null>>>({});
  const [states, setStates] = useState<Partial<Record<Part, PartState>>>({}); // what the queue is doing for each part
  const [fees, setFees] = useState<number | null>(null); // owed, or null before the first fee check
  const [gpa, setGpa] = useState<number | null>(null);
  const [share, setShare] = useState(true);
  const [areas, setAreas] = useState<Area[]>(DEFAULT_AREAS); // kv "areas"
  const [tasks, setTasks] = useState<Task[]>([]); // the week's shares and matches for the areas
  const [zen, setZen] = useState<Record<ZenRule, ZenMode>>({ rest: "auto", early: "auto", night: "auto", balance: "auto" }); // kv "zen.rules"
  const [page, setPage] = useState<"areas" | "rules" | "school" | null>(null); // a level down, as the mockup's own pages
  useEffect(() => { void loadAreas().then(setAreas); void loadZenModes().then(setZen); }, []);
  const saveAreasNow = (a: Area[]) => { setAreas(a); saveAreas(a).catch(() => setToast({ text: t("backupFail"), sub: "" })); };
  const setZenRule = (r: ZenRule, m: ZenMode) => { const next = { ...zen, [r]: m }; setZen(next); saveZenModes(next).catch(() => setToast({ text: t("backupFail"), sub: "" })); };
  const [open, setOpen] = useState<Src | "all" | null>(null); // "all": first connect, ID + both passwords; else one account's field
  const [toast, setToast] = useState<{ text: string; sub: string }>();
  const [now, setNow] = useState(0);
  const [up, setUp] = useState<Update | null>(null); // a newer release on GitHub
  const [autoOn, setAutoOn] = useState(true); // the check at launch; off: no background look, the Version row still checks on tap
  const d = useDownload(), dl = d?.failed ? null : d; // its APK coming down in the background; failed, the row offers it again
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const [asking, setAsking] = useState(false); // the Xoá dữ liệu card
  const refresh = useCallback(async () => {
    const c = await loadCreds();
    setOn(!!c); setId(c?.studentId ?? ""); setHas({ portal: !!c && hasPortal(c), lms: !!c && hasLms(c) });
    setNow(Date.now()); setTimes(await partTimes()); setBad(await loginError());
    setStates(await partStates());
    setTasks(await allTasks());
    const rows = await getFeeRows();
    setFees(rows ? owed(rows) : null);
    setGpa((await getMarks())?.gpa4 ?? null);
  }, []);
  // Rows follow the queue as jobs start and land; the clock catches a retry coming due.
  useEffect(() => onQueue(() => void refresh()), [refresh]);
  useEffect(() => { const h = setInterval(refresh, 30_000); return () => clearInterval(h); }, [refresh]);
  useEffect(() => {
    void Promise.resolve().then(refresh);
    stats.isOptedOut(kvStorage).then((o) => setShare(!o));
    kvGet("theme").then((m) => { if (m === "light" || m === "dark") setMode(m); });
    kvGet("update.auto").then((v) => { const on = v !== "off"; setAutoOn(on); if (on) checkUpdate().then(setUp).catch(() => {}); });
  }, [refresh]);
  useEffect(() => { if (!toast) return; const h = setTimeout(() => setToast(undefined), 4000); return () => clearTimeout(h); }, [toast]);

  // Appearance.setColorScheme makes useColorScheme (and so useTheme) follow; _layout must re-apply kv "theme" at launch.

  // Backup: the share sheet offers Save to Files / iCloud Drive; import reads such a file back and replaces what is on the device.
  const doExport = async () => {
    try {
      const f = new File(Paths.cache, `zen-${new Date().toISOString().slice(0, 10)}.json`);
      f.create({ overwrite: true });
      f.write(await exportAll());
      await Sharing.shareAsync(f.uri, { mimeType: "application/json", UTI: "public.json" });
    } catch { setToast({ text: t("backupFail"), sub: "" }); }
  };
  const doImport = () => Alert.alert(t("importData"), t("importAsk"), [
    { text: t("cancel"), style: "cancel" },
    { text: t("importDo"), style: "destructive", onPress: async () => {
      try {
        const r = await DocumentPicker.getDocumentAsync({ type: "application/json", copyToCacheDirectory: true });
        if (r.canceled) return;
        const n = await importAll(await new File(r.assets[0].uri).text());
        setToast({ text: t("imported", { n }), sub: "" });
      } catch { setToast({ text: t("backupBad"), sub: "" }); }
    } },
  ]);

  // currents-settings "Xoá dữ liệu": the mockup's in-app alert card (ResetDialog), not the system one.
  const reset = async () => { try { await resetAll(); setToast({ text: t("resetDone"), sub: "" }); } catch { setToast({ text: t("backupFail"), sub: "" }); } };
  const doReset = () => setAsking(true);

  const pickMode = async (m: Mode) => { setMode(m); Appearance.setColorScheme(m === "system" ? "unspecified" : m); await kvSet("theme", m); };

  // Closes once the account being connected is in; a wrong or slow one stays open with its note.
  const done = (r: Res) => { if (open && (open === "all" ? r.portal === "ok" || r.lms === "ok" : r[open] === "ok")) setOpen(null); refresh(); };
  const off = async (k: Src) => {
    const lone = !(k === "portal" ? has.lms : has.portal); // the last account out wipes everything
    await disconnect(k);
    setToast({ text: t(lone ? "disconnected" : k === "lms" ? "offdLms" : "offdPortal"), sub: t("pwRemoved") });
    setOpen(null); refresh();
  };
  // The circle queues the part (asking for one already queued adds nothing); marks and fees rows open their screen.
  const pull = (p: Part) => { Haptics.selectionAsync().catch(() => {}); void ask(p); };
  const part = (p: Part, label: string, o: { value?: string; tone?: "ink" | "seal"; go?: () => void; icon: IconName }) => {
    const q = states[p] ?? { st: "" };
    const text = q.st === "run" ? (q.total ? t(p === "tt" ? "weekN" : "updatingN", { n: `${q.done}/${q.total}` }) : t("updating")) : q.st === "wait" ? t("waiting")
      : q.st === "retry" ? t("retryAt", { time: when(q.at!, now) }) : o.value ?? (times[p] ? when(times[p]!, now) : t("neverSynced"));
    const tone = !q.st && o.tone ? (o.tone === "seal" ? "err" : "strong") : undefined;
    return (
      <Row key={p} label={label} icon={o.icon} onPress={o.go ?? (() => pull(p))} right={<>
        <Val tone={tone}>{text}</Val>
        {o.go && <View style={{ opacity: 0.7 }}><Icon name="right" size={18} color={th.muted} /></View>}
        {/* .ring: the circle asks the school again; a running part turns */}
        <Tap onPress={() => pull(p)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("refresh")} style={[s.ring, { borderColor: th.line }]}>
          {q.st === "run" ? <Spin color={th.muted} /> : <Icon name="sync" size={14} color={th.muted} w={2} />}
        </Tap>
      </>} />
    );
  };

  // A grouped section's header (.grp-h)
  const head = (text: string) => <Text style={[s.grpH, { color: th.muted }]}>{text}</Text>;
  const upRow = up || dl;

  return (
    <Sweep>
    <SafeAreaView style={[s.root, { backgroundColor: th.bg }]}>
      {/* iOS: insets follow the keyboard. Android (edge-to-edge, no adjustResize): pad the view by the keyboard. */}
      <KeyboardAvoidingView style={s.root} behavior={Platform.OS === "android" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive">
        {/* .bar: Xong at the right closes the screen; the title is Lexend 200 */}
        <View style={s.bar}>
          {page ? <Tap onPress={() => setPage(null)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("back")} style={s.txt}><Icon name="back" size={20} color={th.ink} /><Text style={{ fontSize: 17, lineHeight: 22, fontFamily: ff("400"), color: th.ink }}>{t("settings")}</Text></Tap> : <View />}
          {!page && <Tap onPress={() => router.back()} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("markDone")} style={s.txt}>
            <Text style={{ fontSize: 17, lineHeight: 22, fontFamily: ff("500"), color: th.ink }}>{t("markDone")}</Text>
          </Tap>}
        </View>
        <Text style={[s.h, { color: th.ink }]}>{page === "areas" ? t("areasSec") : page === "rules" ? t("zenSec") : page === "school" ? t("campusCard") : t("settings")}</Text>
        {page === "areas" && <Animated.View entering={fadeIn}><Areas areas={areas} tasks={tasks} now={now} onSave={saveAreasNow} /></Animated.View>}
        {page === "rules" && <Animated.View entering={fadeIn}><ZenRules modes={zen} onSet={setZenRule} /></Animated.View>}

        {!page && <>
        {/* A newer release (or the download behind it) is one tinted row at the top; it opens the update sheet */}
        {upRow && (
          <View style={{ marginTop: 14 }}>
            <Grp>
              {dl
                ? <Row hl icon="download" label={t("updDownloading", { version: dl.version })} right={<Val>{`${dl.pct}%`}</Val>} />
                : <Row hl icon="download" label={t("hasVersion", { version: up!.version })} right={<View style={{ opacity: 0.7 }}><Icon name="right" size={18} color={th.muted} /></View>}
                    onPress={() => (!autoOn ? undefined : setDlg({ kind: "update", update: up! }))} />}
            </Grp>
          </View>
        )}

        {head(t("theme"))}
        <ThemeSeg mode={mode} onPick={pickMode} />

        {/* How zen plans: each opens its own page */}
        {head(t("planSec"))}
        <Grp>
          <Row icon="scale" label={t("areasSec")} right={<><Val>{t("areasN", { n: areas.length })}</Val><Icon name="right" size={18} color={th.muted} /></>} onPress={() => setPage("areas")} />
          <Row icon="rule" label={t("zenSec")} right={<><Val>{t("rulesOnN", { n: Object.values(zen).filter((m) => m !== "off").length })}</Val><Icon name="right" size={18} color={th.muted} /></>} onPress={() => setPage("rules")} />
        </Grp>
        {head(t("connectSec"))}
        <Grp>
          <Row icon="school" label={t("campusCard")} right={<><Val tone={bad ? "err" : on ? "ok" : undefined}>{bad ? t("campusNeedPw") : on ? t("connected") : t("campusOff")}</Val><Icon name="right" size={18} color={th.muted} /></>} onPress={() => setPage("school")} />
        </Grp>
        {on === false && <Text style={[s.exp, s.footN, { color: th.muted }]}>{t("campusOptional")}</Text>}
        </>}
        {page === "school" && <Text style={[s.exp, { color: th.muted }]}>{t("campusLede")}</Text>}

        {/* Online (timetable, exams, marks) and LMS (assignments) are separate sections: each connects, syncs and disconnects on its own. */}
        {page === "school" && on === false && (
          <Animated.View entering={fadeIn} exiting={fadeOut} layout={glide} style={{ marginTop: 16 }}>
            {true && <Animated.View entering={fadeIn} exiting={fadeOut} layout={glide}><ConnectForm initialId={id} onResult={done} onFirst={setFirst} /></Animated.View>}
          </Animated.View>
        )}
        {page === "school" && on && (["portal", "lms"] as const).map((k) => {
          const err = bad === k || bad === "both";
          const isOn = has[k] || err;
          const name = k === "portal" ? t("srcPortal") : t("srcLms");
          return (
            <Animated.View key={k} layout={glide} style={{ marginTop: 22 }}>
              {isOn && open !== k ? (
                <Animated.View entering={fadeIn} exiting={fadeOut} layout={glide}>
                  {/* .art.acct: Online is the lecture current, LMS the assignment one; a changed password turns only that card to the exam current. */}
                  <Tap onPress={err ? () => setOpen(k) : undefined} disabled={!err} scale={0.98} style={[s.acct, { borderColor: th.dark ? th.artLine : th.line, backgroundColor: th.well }]}>
                    <Current mode="head" kind={err ? "exam" : k === "portal" ? "lecture" : "assignment"} seed={k === "portal" ? 5 : 2} />
                    <View style={s.acctIn}>
                      <Text style={[s.mt, { color: th.muted }]}>{id}</Text>
                      <Text style={[s.acctT, { color: th.ink }]} numberOfLines={2}>{err ? t(k === "portal" ? "changedPortal" : "changedLms") : name}</Text>
                      <Text style={[s.mt, { color: th.muted }]}>{err ? t("tapRetype") : t(k === "portal" ? "secPortal" : "secLms")}</Text>
                    </View>
                  </Tap>
                  {!err && (k === "lms"
                    ? <View style={{ marginTop: 10 }}><Grp>{part("lms", t("partLms"), { icon: "book" })}</Grp></View>
                    : <View style={{ marginTop: 10 }}><Grp>
                        {part("tt", t("partTt"), { icon: "cal" })}
                        {part("ex", t("partEx"), { icon: "cal" })}
                        {part("marks", t("marks"), { icon: "chart", value: gpa != null ? gpa.toFixed(2).replace(".", ",") : undefined, tone: "ink", go: () => router.push("/marks") })}
                        {part("fees", t("fees"), { icon: "wallet", value: fees === null ? undefined : fees > 0 ? t("feesLeft", { amount: vnd(fees) }) : t("paidAll"), tone: fees ? "seal" : undefined, go: () => router.push("/fees") })}
                      </Grp></View>)}
                  {/* the links under the group: change the password muted, disconnect in err */}
                  <View style={s.off}>
                    <Tap onPress={() => setOpen(k)} hitSlop={8} accessibilityRole="button"><Text style={{ fontSize: 15, lineHeight: 20, fontFamily: ff("500"), color: th.muted }}>{t("changePw")}</Text></Tap>
                    <Tap onPress={() => off(k)} hitSlop={8} accessibilityRole="button"><Text style={{ fontSize: 15, lineHeight: 20, fontFamily: ff("500"), color: th.err }}>{t(k === "portal" ? "offPortal" : "offLms")}</Text></Tap>
                  </View>
                </Animated.View>
              ) : (
                <>
                  <Grp>
                    <Row icon={isOn ? "shield" : "upload"} label={t(isOn ? "changePw" : k === "portal" ? "addPortal" : "addLms")} right={<Chevron open={open === k} size={16} color={th.muted} />} onPress={() => setOpen(open === k ? null : k)} />
                  </Grp>
                  {open === k && <Animated.View entering={fadeIn} exiting={fadeOut} layout={glide}><ConnectForm key={k} initialId={id} hideId={on} only={k} focus={k} onResult={done} onFirst={setFirst} /></Animated.View>}
                </>
              )}
            </Animated.View>
          );
        })}

        {!page && <>
        {head(t("dataSec"))}
        <Grp>
          <Row icon="upload" label={t("exportData")} onPress={doExport} />
          <Row icon="download" label={t("importData")} onPress={doImport} />
          {(
            <Row icon="shield" label={t("stats")} right={<Switch value={share} onValueChange={(v) => { setShare(v); stats.setOptOut(kvStorage, !v); }} accessibilityLabel={t("stats")} trackColor={{ false: th.chip, true: th.ok }} />} />
          )}
          <Row icon="trash" danger color={th.err} label={t("resetData")} onPress={doReset} />
        </Grp>

        <View style={{ marginTop: 22 }}>{head(t("appSec"))}</View>
        <Grp>
          <Row icon="download" label={t("autoUpdate")} right={<Switch value={autoOn} onValueChange={(n) => { setAutoOn(n); if (!n) setUp(null); void kvSet("update.auto", n ? "on" : "off"); }} accessibilityLabel={t("autoUpdate")} trackColor={{ false: th.chip, true: th.ok }} />} />
        </Grp>
        {/* settings.html Version: a newer release turns it vermilion and opens the update sheet; the switch only controls the look at launch. */}
        <Tap variant="fade" disabled={!!dl || !autoOn} onPress={() => (dl || !autoOn ? undefined : up ? setDlg({ kind: "update", update: up }) : setDlg({ kind: "new", version: installed, notes }))} style={s.foot}>
          <Text style={{ fontSize: 14, lineHeight: 21, fontFamily: ff("400"), color: up && !dl ? th.err : th.muted, textAlign: "center" }}>
            {dl ? t("downloadingPct", { n: dl.pct }) : up ? t("hasVersion", { version: up.version }) : `zen ${installed} · ${buildHash}`}
          </Text>
        </Tap>
        </>}
      </ScrollView>
      </KeyboardAvoidingView>
      {toast ? <Toast key={toast.text + toast.sub} text={toast.text} sub={toast.sub} ms={4000} onDismiss={() => setToast(undefined)} /> : null}
      {first && <LogoState state={first} onLater={() => setFirst(null)} onRetry={async () => { setFirst("load"); await Promise.all([syncNow().catch(() => {}), new Promise((r) => setTimeout(r, 1200))]); // a failure answers in milliseconds: hold the loading leaf long enough to read as "trying"
 setFirst((await syncStatus()).last ? null : "err"); refresh(); }} />}
      {dlg && <UpdateDialog d={dlg} onClose={() => setDlg(null)} />}
      {asking && <ResetDialog onReset={() => void reset()} onBackup={doExport} onClose={() => setAsking(false)} />}
    </SafeAreaView>
    </Sweep>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: space.gutter, paddingBottom: 40 },
  bar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4, height: 44 }, // .bar
  txt: { height: 44, flexDirection: "row", alignItems: "center" }, // .txt
  h: { fontSize: font.h, lineHeight: 33, fontFamily: fd("200"), letterSpacing: track(font.h), marginTop: 8 }, // .h: Lexend 200 29
  grpH: { marginTop: 22, marginBottom: 8, marginHorizontal: 4, fontSize: 14, lineHeight: 20, fontFamily: ff("400") }, // .grp-h
  grp: { borderRadius: 22, borderWidth: 1, overflow: "hidden" }, // .grp: an inset hairline
  rw: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 10, paddingHorizontal: 16 }, // .rw
  sep: { position: "absolute", top: 0, right: 0, height: 1 }, // hairline between rows
  ic: { width: 22, alignItems: "center" },
  lbl: { flex: 1, minWidth: 0, fontSize: font.base, lineHeight: 22, fontFamily: ff("400") },
  right: { flexDirection: "row", alignItems: "center", gap: 8 },
  val: { flexDirection: "row", alignItems: "center", gap: 6 }, // .v
  okDot: { width: 7, height: 7, borderRadius: 4 },
  ring: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, alignItems: "center", justifyContent: "center" }, // .ring
  seg: { flexDirection: "row", padding: 3, borderRadius: 14 }, // .seg
  segOn: { boxShadow: "0 1px 3px rgba(0,0,0,0.08)" }, // .seg span.on
  segI: { flex: 1, minWidth: 0, height: 38, borderRadius: 11, borderWidth: 1, borderColor: "transparent", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  acct: { marginTop: 18, height: 112, borderRadius: 26, overflow: "hidden", borderWidth: 1 }, // .art.acct
  acctIn: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, paddingHorizontal: 20, paddingVertical: 18 },
  acctT: { marginTop: 2, fontSize: 24, lineHeight: 29, fontFamily: fd("300"), letterSpacing: track(24) }, // .t 24
  mt: { fontSize: 15, lineHeight: 20, fontFamily: ff("400") }, // .mt
  off: { marginTop: 16, marginHorizontal: 6, flexDirection: "row", justifyContent: "space-between" },
  foot: { marginTop: 18, paddingVertical: 4 }, // .foot-n: version, centred
  footN: { marginTop: 8, marginHorizontal: 6, fontSize: 14, lineHeight: 21 }, // .foot-n: 14, inset 6
  exp: { marginTop: 6, marginBottom: 12, fontSize: 15, lineHeight: 22, fontFamily: ff("400") }, // .foot-n: the note above a group
  area: { padding: 16 }, // .area
  top: { flexDirection: "row", alignItems: "center", gap: 10 },
  kindDot: { width: 7, height: 7, borderRadius: 4 }, // .kind
  name: { flex: 1, minWidth: 0, fontSize: 17, lineHeight: 22, fontFamily: ff("500"), paddingVertical: 0 },
  step: { flexDirection: "row", alignItems: "center", height: 36, borderRadius: 99, borderWidth: 1 }, // .step
  stepB: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  stepV: { minWidth: 38, textAlign: "center", fontSize: 15, lineHeight: 20, fontFamily: ff("500"), fontVariant: ["tabular-nums"] },
  share: { marginTop: 14, height: 8, borderRadius: 99 }, // .share
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 99 },
  tick: { position: "absolute", top: -4, height: 16, width: 2, borderRadius: 1 },
  shareL: { marginTop: 6, flexDirection: "row", justifyContent: "space-between", gap: 8 }, // .share-l
  kw: { marginTop: 10, flexDirection: "row", flexWrap: "wrap", gap: 6 }, // .chips
  chip: { height: 32, paddingLeft: 12, paddingRight: 9, borderRadius: 99, flexDirection: "row", alignItems: "center", gap: 6 }, // .chip
  chipAdd: { paddingRight: 12, borderWidth: 1, backgroundColor: "transparent" },
  chipIn: { fontSize: 14, lineHeight: 20, fontFamily: ff("400"), paddingVertical: 0 },
  fldE: { marginTop: 8, marginHorizontal: 4, flexDirection: "row", alignItems: "center", gap: 6 }, // .fld-e
  del: { alignSelf: "flex-start", marginTop: 10, minHeight: 36, justifyContent: "center" },
  field: { minHeight: 44, borderRadius: 16, borderWidth: 1, paddingHorizontal: 16, fontSize: 15, lineHeight: 20, fontFamily: ff("500") },
  addB: { alignSelf: "flex-start", marginTop: 10, height: 40, paddingHorizontal: 16, borderRadius: 99, borderWidth: 1, alignItems: "center", justifyContent: "center" }, // .pill.sm
  rule: { padding: 16 }, // .rule
  q: { fontSize: 17, lineHeight: 22, fontFamily: ff("500") }, // .tt
  d: { marginTop: 2, marginBottom: 12, fontSize: 15, lineHeight: 20, fontFamily: ff("400") }, // .rule .d
});
