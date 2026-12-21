import { StyleSheet, Text, View } from "react-native";
import { bolded } from "@/zen/components/bold";
import { Icon, Logo, seedOf } from "@/zen/components/art";
import { Current } from "@/zen/components/current";
import { useTheme, font, ff, type TypeName } from "@/zen/lib/theme";

/** A calm card in place of rows: a label, a title, a line, the logo leaf. */
export function RestCard({ lab, title, sub, leaf = "line", h = 220, art, icon }: { lab?: string; title: string; sub: string; leaf?: "line" | "color"; h?: number; art?: TypeName; icon?: "leaf" }) {
  const th = useTheme();
  const tone = th.ink, muted = th.muted; // currents: ink on the card, the current runs behind it (white on paper was unreadable)
  const shadow = undefined;
  return (
    <View style={[s.rest, art ? s.restArt : null, { backgroundColor: art ? th.well : th.chip, minHeight: h }]}>
      {art && <Current mode="now" kind={art} seed={seedOf(title)} />}
      {!!lab && <Text style={[s.lab, { color: muted }, shadow]}>{lab}</Text>}
      {icon ? null : <View style={s.restLf}><Logo size={52} mode={leaf} color={tone} /></View>}
      <Text style={[s.restT, { color: tone }, shadow]}>{icon && <Icon name={icon} size={24} color={tone} w={1.8} />}{icon && " "}{title}</Text>
      <Text style={[s.restS, { color: muted }, shadow]}>{bolded(sub, { color: tone })}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  lab: { fontSize: font.label, fontFamily: ff("400") }, // .sec: 16, regular, muted
  rest: { marginTop: 18, borderRadius: 28, padding: 20 },
  restArt: { borderRadius: 34, overflow: "hidden" }, // calm.html .art: 34px radius
  restLf: { position: "absolute", top: 18, right: 18 },
  restT: { marginTop: "auto", paddingRight: 58, fontSize: 24, lineHeight: 32, fontFamily: ff("500"), letterSpacing: -0.48 },
  restS: { marginTop: 6, fontSize: 17, lineHeight: 22, fontFamily: ff("500") }, // calm.html .small: 17px
});
