import { useEffect, useState } from "react";
import Svg, { Circle } from "react-native-svg";
import { AppState, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Mark } from "@/components/animals";
import { Tap } from "@/components/tap";
import { Toast } from "@/components/toast";
import { t } from "@/lib/i18n";
import { kvGet, kvSet } from "@/lib/store";
import { useTheme, ff, fd, track } from "@/lib/theme";
import { checkUpdate, install, installed, notes, useDownload } from "@/lib/update";
import type { Update } from "@/lib/update-version";

/** settings.html: "update" offers a newer release; "new" shows the notes of the version now installed. */
export type Dlg = { kind: "update"; update: Update } | { kind: "new"; version: string; notes: string[] };

/** settings.html Update sheet: a bottom sheet over a dimmed screen (.sheet). Modal so it also sits above the settings screen. */
export function UpdateDialog({ d, onClose }: { d: Dlg; onClose: () => void }) {
  const th = useTheme(), ins = useSafeAreaInsets(), win = useWindowDimensions();
  const up = d.kind === "update";
  // the download runs behind: the sheet closes at once and the top toast shows the ring (DownloadToast)
  const go = (via?: "altstore") => { if (up) void (via ? install(d.update, via) : install(d.update)); onClose(); };
  const label = !up ? t("gotIt") : Platform.OS === "ios" ? t("installSideStore") : t("updateBtn");
  return (
    <Modal transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {/* .scrim: light rgba(19,33,58,.22), night rgba(0,0,0,.55); a tap outside closes */}
      <View style={[s.scrim, { backgroundColor: th.dark ? "rgba(0,0,0,.55)" : "rgba(19,33,58,.22)" }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t("close")} />
        {/* A long changelog scrolls inside the sheet; the buttons always stay on screen */}
        <View style={[s.sheet, { maxHeight: Math.min(win.height * 0.6, win.height - ins.top - 24), width: win.width, backgroundColor: th.bg, paddingBottom: 38 + ins.bottom, boxShadow: th.dark ? "0 -1px 0 #1a2232, 0 -20px 40px rgba(0,0,0,.6)" : "0 -10px 30px rgba(0,0,0,.18)" }]} accessibilityViewIsModal>
          <View style={[s.grab, { backgroundColor: th.line }]} />
          <View style={s.labRow}><Mark kind="serpent" size={20} /><Text style={[s.lab, { color: th.muted }]}>{t(up ? "newVersion" : "whatsNew")}</Text></View>
          <Text style={[s.h, { color: th.ink }]}>zen {up ? d.update.version : d.version}</Text>
          <ScrollView style={s.list} contentContainerStyle={s.listIn} showsVerticalScrollIndicator>
            {(up ? d.update.notes : d.notes).map((n, i) => (
              <View key={i} style={s.li}><View style={[s.dot, { backgroundColor: th.muted }]} /><Text style={[s.note, { color: th.ink, flex: 1, minWidth: 0 }]}>{n}</Text></View>
            ))}
          </ScrollView>
          <Tap onPress={() => go()} style={[s.btn, { backgroundColor: th.ink }]} accessibilityRole="button">
            <Text style={[s.bt, { color: th.onAccent }]}>{label}</Text>
          </Tap>
          {up && Platform.OS === "ios" && <Tap onPress={() => go("altstore")} style={[s.sec, { borderColor: th.line }]} accessibilityRole="button"><Text style={[s.st, { color: th.ink }]}>{t("installAltStore")}</Text></Tap>}
          {up && <Tap onPress={onClose} hitSlop={8} accessibilityRole="button"><Text style={[s.ghost, { color: th.muted }]}>{t("notNow")}</Text></Tap>}
        </View>
      </View>
    </Modal>
  );
}

/** currents-settings "Xoá dữ liệu": the alert card over the scrim (inset 34, 260 from the top, r26), a Lexend title, what goes, then
 *  the red Xoá, Sao lưu trước, and a quiet Huỷ. */
export function ResetDialog({ onReset, onBackup, onClose }: { onReset: () => void; onBackup: () => void; onClose: () => void }) {
  const th = useTheme();
  return (
    <Modal transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={[s.dim, { backgroundColor: th.dark ? "rgba(0,0,0,.55)" : "rgba(19,33,58,.22)" }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t("cancel")} />
        <View accessibilityViewIsModal accessibilityRole="alert" style={[s.alert, { backgroundColor: th.raise, boxShadow: th.dark ? "inset 0 0 0 1px #1e2a40" : "0 30px 60px -30px rgba(19,33,58,.5)" }]}>
          <Text style={[s.aq, { color: th.ink }]}>{t("resetQ")}</Text>
          <Text style={[s.ap, { color: th.muted }]}>{t("resetAsk")}</Text>
          <Tap onPress={() => { onClose(); onReset(); }} accessibilityRole="button" style={[s.btn, s.abtn, { marginTop: 16, backgroundColor: th.err }]}><Text style={[s.bt, { color: "#fff" }]}>{t("resetGo")}</Text></Tap>
          <Tap onPress={() => { onClose(); onBackup(); }} accessibilityRole="button" style={[s.sec, { borderColor: th.line }]}><Text style={[s.st, { color: th.ink }]}>{t("backupFirst")}</Text></Tap>
          <Tap onPress={onClose} accessibilityRole="button" style={[s.sec, { borderColor: "transparent" }]}><Text style={[s.st, { color: th.muted }]}>{t("cancel")}</Text></Tap>
        </View>
      </View>
    </Modal>
  );
}

/** .dlring: the download's share as an arc (r19, 3pt), the track in line, from twelve o'clock. */
export function Ring({ pct, color, size = 46 }: { pct: number; color: string; size?: number }) {
  const th = useTheme(), w = 3, r = size / 2 - 4, c = 2 * Math.PI * r;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }}>
    <Svg width={size} height={size}>
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={th.line} strokeWidth={w} fill="none" />
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={w} fill="none" strokeLinecap="round"
        strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - pct / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    </Svg>
    </View>
  );
}

/** settings.html "Downloading" and "Download failed": the top toast while the APK comes down, over any screen; the installer opens when it is done. */
export function DownloadToast() {
  const th = useTheme(), dl = useDownload();
  if (!dl) return null;
  if (dl.failed) return <Toast error text={t("updFailed", { version: dl.version })} sub={t("updFailedSub")} lead={<Ring pct={dl.pct} color={th.err} />} />;
  return <Toast text={t("updDownloading", { version: dl.version })} sub={t("updDownloadingSub", { n: dl.pct })} lead={<Ring pct={dl.pct} color={th.ink} />} />;
}

let offered: string | null = null; // each version is offered once a run
let checkedAt = 0; // settings.html: launch always checks GitHub; a return at most every 15 minutes

/** Mounted once in _layout: what's new after an update (once), then any newer release on launch and on return. */
export function UpdatePrompt() {
  const [d, setD] = useState<Dlg | null>(null);
  useEffect(() => {
    if (__DEV__) return;
    void (async () => {
      const seen = await kvGet("seenVersion");
      if (seen === installed) return;
      await kvSet("seenVersion", installed);
      if (!seen) return; // a fresh install has nothing "new"
      if (notes.length) setTimeout(() => setD((c) => c ?? { kind: "new", version: installed, notes }), 1200); // after the first screen has settled, so the modal does not fight its mount
    })();
    const check = (launch = false) => { if (!launch && Date.now() - checkedAt < 15 * 60_000) return; checkedAt = Date.now(); void checkUpdate().then((u) => {
      if (!u || offered === u.version) return;
      offered = u.version;
      setD((c) => c ?? { kind: "update", update: u });
    }); };
    check(true);
    const sub = AppState.addEventListener("change", (st) => st === "active" && check());
    return () => sub.remove();
  }, []);
  return <>{d && <UpdateDialog d={d} onClose={() => setD(null)} />}<DownloadToast /></>;
}

const s = StyleSheet.create({
  scrim: { flex: 1, justifyContent: "flex-end" },
  dim: { flex: 1 },
  alert: { position: "absolute", left: 34, right: 34, top: 260, borderRadius: 26, paddingTop: 22, paddingHorizontal: 20, paddingBottom: 16 }, // .alert
  aq: { textAlign: "center", fontSize: 22, lineHeight: 28, fontFamily: fd("300") }, // .alert .q
  ap: { marginTop: 8, textAlign: "center", fontSize: 15, lineHeight: 22, fontFamily: ff("400") }, // .alert p
  abtn: { marginTop: 10 },
  sheet: { borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingTop: 10, paddingHorizontal: 24 }, // .sheet: 10 / 24 / 38
  grab: { alignSelf: "center", width: 38, height: 5, borderRadius: 3, marginBottom: 14 },
  list: { flexGrow: 0, flexShrink: 1, marginTop: 12, marginHorizontal: -24 }, // full-bleed: the scrollbar sits on the sheet edge
  listIn: { gap: 10, paddingHorizontal: 24 },
  labRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  lab: { fontSize: 15, lineHeight: 20, fontFamily: ff("400") }, // .mt
  h: { marginTop: 4, fontSize: 26, lineHeight: 31, fontFamily: fd("300"), letterSpacing: track(26) }, // .sheet .q
  li: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 9 }, // .notes li::before
  note: { fontSize: 16, lineHeight: 23, fontFamily: ff("400") }, // 16 / 1.45
  btn: { marginTop: 20, height: 52, borderRadius: 99, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" }, // .pill.solid.wide
  bt: { fontSize: 16, fontFamily: ff("500") },
  sec: { marginTop: 10, height: 52, borderRadius: 99, borderWidth: 1, alignItems: "center", justifyContent: "center" }, // .pill.wide
  st: { fontSize: 16, fontFamily: ff("500") },
  ghost: { marginTop: 14, textAlign: "center", fontSize: 16, fontFamily: ff("400") },
});

