import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from "react-native";
import { Icon } from "@/components/art";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { fadeIn, fadeOut, glide, Tap, settle } from "@/components/tap";
import { t } from "@/lib/i18n";
import { connect, syncNow, syncStatus } from "@/lib/sync";
import { useTheme, font, ff } from "@/lib/theme";

const API_KEY = process.env.EXPO_PUBLIC_DLU_API_KEY ?? "";
// unset falls back to the campus defaults in dlu/client.ts
const PORTAL_URL = process.env.EXPO_PUBLIC_DLU_PORTAL_URL || undefined;
const LMS_URL = process.env.EXPO_PUBLIC_DLU_LMS_URL || undefined;
type Check = "ok" | "wrong" | "slow" | "off";
export type Res = { portal: Check; lms: Check };

function Field({ label, hint, note, bad, slow, ...p }: { label: string; hint?: string; note?: string; bad?: boolean; slow?: boolean } & React.ComponentProps<typeof TextInput>) {
  const th = useTheme();
  const x = useSharedValue(0);
  // A wrong password shakes its field, like the iOS passcode screen.
  useEffect(() => {
    if (!bad) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    x.set(withSequence(withTiming(-8, { duration: 50 }), withTiming(8, { duration: 70 }), withTiming(-5, { duration: 60 }), settle(0, 160)));
  }, [bad, x]);
  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return (
    <>
      {/* .fld: a raised field on a hairline; a refused password gets the 1.5 red ring, its line below says why */}
      <Animated.View layout={glide} style={[s.field, { backgroundColor: th.raise, borderColor: bad ? th.err : th.line, borderWidth: bad ? 1.5 : 1 }, shake]}>
        <Text style={[s.lab, { color: th.muted }]}>{hint ? `${label} · ${hint}` : label}</Text>
        <TextInput {...p} accessibilityLabel={label} style={[s.input, { color: th.ink }]} placeholder={t("fieldPh")} placeholderTextColor={th.muted} selectionColor={th.pick} cursorColor={th.pick} autoCapitalize="none" autoCorrect={false} />
      </Animated.View>
      {note ? (
        <Animated.View key={note} entering={fadeIn} exiting={fadeOut} layout={glide} style={s.note} accessibilityLiveRegion="polite">
          <Icon name={bad ? "alert" : "clock"} size={16} color={bad ? th.err : th.muted} w={2} />
          <Text style={{ flexShrink: 1, fontSize: 14, lineHeight: 20, fontFamily: ff("500"), color: bad ? th.err : th.muted }}>{note}</Text>
        </Animated.View>
      ) : null}
    </>
  );
}

/** Inline connect fields. Each account reports on its own: wrong = red on that field, slow = neutral note under it. onResult runs after connect + sync. */
/** `onFirst`: the first sync ever runs behind logo.html's loading state, and a failed one shows its error state. */
export function ConnectForm({ initialId, focus, hideId, only, onResult, onFirst }: { initialId: string; hideId?: boolean; only?: "portal" | "lms"; focus?: "portal" | "lms"; onResult: (r: Res) => void; onFirst?: (s: "load" | "err" | null) => void }) {
  const th = useTheme();
  const [id, setId] = useState(initialId);
  const [pw, setPw] = useState("");
  const [lms, setLms] = useState("");
  const [res, setRes] = useState<Res | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!id.trim() || (!pw && !lms) || busy) return; // a blank password skips that source; one is needed
    setBusy(true);
    let loading = false;
    try {
      const r = await connect({ studentId: id.trim(), password: pw, lmsPassword: lms || undefined, portalApiKey: API_KEY, portalUrl: PORTAL_URL, lmsUrl: LMS_URL });
      setRes(r);
      if ([r.portal, r.lms].some((c) => c === "ok" || c === "slow")) {
        const first = !(await syncStatus()).last;
        if (first) { onFirst?.("load"); loading = true; }
        await syncNow(only); // one field open: just that account's jobs
        if (first) onFirst?.((await syncStatus()).last ? null : "err");
        loading = false;
      }
      onResult(r);
    } catch {
      if (loading) onFirst?.("err"); // never leave the first-run loading screen up
      else setRes({ portal: only === "lms" ? "off" : "slow", lms: only === "portal" ? "off" : "slow" }); // a throw reads as "couldn't reach", not silence
    } finally {
      setBusy(false); // a throw (store, keychain) must not leave the button spinning; the user can tap again
    }
  };
  const note = (c: Check | undefined, wrong: string, slow: string) => (c === "wrong" ? wrong : c === "slow" ? slow : undefined);
  const retry = !!res && (res.portal === "wrong" || res.portal === "slow" || res.lms === "wrong" || res.lms === "slow");
  return (
    <View>
      {!hideId && <Field label={t("studentId")} value={id} onChangeText={setId} keyboardType="number-pad" />}
      {only !== "lms" && <Field label={t("portalPwLab")} value={pw} onChangeText={setPw} secureTextEntry autoFocus={focus === "portal"}
        bad={res?.portal === "wrong"} slow={res?.portal === "slow"} note={note(res?.portal, t("wrongPortal"), t("slowPortal"))} />}
      {only !== "portal" && <Field label={t("lmsPwLab")} hint={only === "lms" ? undefined : t("optional")} value={lms} onChangeText={setLms} secureTextEntry autoFocus={focus === "lms"}
        bad={res?.lms === "wrong"} slow={res?.lms === "slow"} note={note(res?.lms, t("wrongLms"), t("slowLms"))} />}
      <Animated.View layout={glide}>
        {/* .pill.solid.wide: one solid action, full width */}
        <Tap onPress={() => void go().catch(() => {})} disabled={busy} style={[s.btn, { backgroundColor: th.ink }]}>
          {busy
            ? <Animated.View key="busy" entering={fadeIn}><ActivityIndicator color={th.onAccent} /></Animated.View>
            : <Animated.Text key={retry ? "retry" : "go"} entering={fadeIn} style={{ fontSize: font.label, fontFamily: ff("500"), color: th.onAccent }}>{retry ? t("retry") : t("connect")}</Animated.Text>}
        </Tap>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  field: { minHeight: 60, marginTop: 10, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 16, justifyContent: "center", gap: 2 },
  lab: { fontSize: 13, lineHeight: 17, fontFamily: ff("500") },
  input: { fontSize: font.base, lineHeight: Math.round(font.base * 1.3), height: Math.round(font.base * 1.3), fontFamily: ff("400"), letterSpacing: 0.85, padding: 0 }, // .fld b: 17px, tracking .05em
  note: { marginTop: 6, marginHorizontal: 4, flexDirection: "row", alignItems: "center", gap: 6 }, // .fld-e
  btn: { marginTop: 22, height: 52, borderRadius: 99, alignItems: "center", justifyContent: "center" },
});
