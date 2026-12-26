import { Pressable, View } from "react-native";
import Animated from "react-native-reanimated";
import { T } from "@/components/home/t";
import { UiIcon } from "@/components/Icons";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Glass } from "@/components/ui/glass";
import { Text } from "@/components/ui/text";
import type { Kind } from "@/components/ui/type-badge";
import type { EditMsg } from "@/hooks/use-edit-state";
import { t } from "@/lib/i18n";
import { APPEAR } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** What the sheet waits on: a line previewing, or a save. */
type Loading = "preview" | "save" | null;
/** The first fixed event a change lands on, and how many more. */
type Clash = { title: string; when: string; more: number };

/** What the sheet says back to a line it could not take (mockups/app.js `MSG`). */
function lines(msg: Exclude<EditMsg, "">, clash?: Clash | null): { kind: Kind; icon: "warn" | "offline"; title: string; body: string } {
	switch (msg) {
		case "unclear":
			return { kind: "task", icon: "warn", title: t("Didn't get that"), body: t("Try tomorrow evening") };
		case "full":
			return { kind: "exam", icon: "warn", title: t("That time doesn't fit"), body: t("Try another day") };
		case "same":
			return { kind: "task", icon: "warn", title: t("Nothing changes"), body: t("Try something else") };
		case "none":
			return { kind: "task", icon: "warn", title: t("No session then"), body: t("Try another day") };
		case "last":
			return { kind: "task", icon: "warn", title: t("Only 1 session left"), body: t("Keep the last one") };
		case "clash":
			return {
				kind: "exam",
				icon: "warn",
				title: t("Lands on a fixed event"),
				body: clash ? [clash.title, clash.when, ...(clash.more ? [t("and {count} more", { count: clash.more })] : [])].join(", ") : "",
			};
		case "offline":
			return { kind: "task", icon: "offline", title: t("You're offline"), body: t("Your text is saved") };
		case "quota":
			return { kind: "task", icon: "warn", title: t("Limit reached"), body: t("Try again later") };
	}
}

/** The sheet's answer to the line: a banner, with "keep it late" when the preview has no room before the deadline. */
export function EditMessage({
	msg,
	onKeepLate,
	clash,
	onSaveAnyway,
	disabled,
}: {
	msg: Exclude<EditMsg, "">;
	onKeepLate?: () => void;
	clash?: Clash | null;
	onSaveAnyway?: () => void;
	disabled?: boolean;
}) {
	const m = lines(msg, clash);
	const [action, run] = msg === "clash" ? [t("Save anyway"), onSaveAnyway] : msg === "full" && onKeepLate ? [t("Keep it late"), onKeepLate] : [];
	return (
		<Animated.View entering={APPEAR} testID={`edit.msg.${msg}`} style={{ marginTop: 12 }}>
			<Banner
				icon={m.icon}
				kind={m.kind}
				title={m.title}
				body={m.body}
				action={action}
				onAction={disabled ? undefined : run}
			/>
		</Animated.View>
	);
}

/** What the line read waits here until Save: one change in full, more fold into a row that opens the review. */
export function EditPending({
	sentence,
	count,
	onReview,
	onDiscard,
	onSave,
	loading = null,
}: {
	sentence: string;
	count: number;
	onReview: () => void;
	onDiscard: () => void;
	onSave: () => void;
	loading?: Loading;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const row = { flexDirection: "row" as const, alignItems: "center" as const, gap: 10, minHeight: 48, paddingHorizontal: 4 };
	return (
		<Animated.View entering={APPEAR} accessibilityLabel={t("Preview of the change")} style={{ marginTop: 12 }}>
			{count > 1 ? (
				<Pressable testID="edit.review" accessibilityRole="button" onPress={onReview} className="active:opacity-70" style={row}>
					<UiIcon name="check" size={24} color={token(dark, "mintInk")} />
					<T style={{ flex: 1 }}>
						{t("{count} changes", { count })}
					</T>
					<UiIcon name="right" size={24} color={token(dark, "mutedForeground")} />
				</Pressable>
			) : (
				<View testID="edit.said" style={row}>
					<UiIcon name="check" size={24} color={token(dark, "mintInk")} />
					<T style={{ flex: 1 }}>
						{sentence}
					</T>
				</View>
			)}
			<SaveRow onDiscard={onDiscard} onSave={onSave} loading={loading} />
		</Animated.View>
	);
}

/** Cancel as a round cross, Save as the wide pill (mockups `round x big` and `btn go full`). */
export function SaveRow({
	onDiscard,
	onSave,
	loading = null,
}: {
	onDiscard: () => void;
	onSave: () => void;
	loading?: Loading;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	return (
		<View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 }}>
			<Button
				testID="edit.discard"
				variant="secondary"
				accessibilityLabel={t("Cancel")}
				style={{ width: 64, height: 64, paddingHorizontal: 0 }}
				disabled={!!loading}
				onPress={onDiscard}
			>
				<UiIcon name="x" size={26} color={token(dark, "foreground")} />
			</Button>
			<Button testID="edit.save" style={{ flex: 1 }} disabled={!!loading} loading={loading === "save"} loadingLabel={t("Saving")} onPress={onSave}>
				<UiIcon name="check" size={24} color={token(dark, "background")} />
				<Text>{t("Save")}</Text>
			</Button>
		</View>
	);
}

/** How far a delete reaches, in the place of the buttons; the cross keeps every sitting. */
export function ScopeAsk({ picks, onPick, onKeep }: { picks: { key: "one" | "later"; ids: string[] }[]; onPick: (ids: string[]) => void; onKeep: () => void }) {
	const dark = useColorScheme().isDarkColorScheme;
	return (
		<Animated.View entering={APPEAR} accessibilityLabel={t("Delete which ones?")} style={{ marginTop: 12 }}>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
				<View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 4 }}>
					<UiIcon name="trash" size={24} color={token(dark, "foreground")} />
					<T style={{ flex: 1 }}>
						{t("Delete which ones?")}
					</T>
				</View>
				<Pressable testID="edit.keep" accessibilityRole="button" accessibilityLabel={t("Keep all")} onPress={onKeep} className="active:opacity-70">
					<Glass radius={24} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
						<UiIcon name="x" size={26} color={token(dark, "foreground")} />
					</Glass>
				</Pressable>
			</View>
			<View style={{ gap: 8, marginTop: 8 }}>
				{picks.map((p) => (
					<Button key={p.key} testID={`edit.scope.${p.key}`} variant="destructive" size="act" style={{ width: "100%" }} onPress={() => onPick(p.ids)}>
						<Text>{p.key === "one" ? t("This one only") : t("This one and later ({count})", { count: p.ids.length })}</Text>
					</Button>
				))}
			</View>
		</Animated.View>
	);
}
