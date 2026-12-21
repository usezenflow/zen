import { zonedDate } from "@/core";
import type { Session } from "@/shared";
import { format } from "date-fns";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { View } from "react-native";
import { EditMessage, EditPending, ScopeAsk } from "@/components/home/edit-bar";
import { EditInfo } from "@/components/home/edit-info";
import { EditLine } from "@/components/home/edit-line";
import { EditReview } from "@/components/home/edit-review";
import { InlineField } from "@/components/home/inline-field";
import { OverlaySheet } from "@/components/home/overlay-sheet";
import { T } from "@/components/home/t";
import { UiIcon } from "@/components/Icons";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { TypeBadge } from "@/components/ui/type-badge";
import { useEditState } from "@/hooks/use-edit-state";
import { useFieldSave } from "@/hooks/use-field-save";
import { whenText } from "@/lib/home/edit-diff";
import { editHints } from "@/lib/home/edit-hints";
import { t } from "@/lib/i18n";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

export interface EditSheetProps {
	session: Session;
	sessions: Session[];
	tz: string;
	now: Date;
	/** Every session the open sheet previews, at its new values, so the day behind redraws live. Null puts them back. */
	onPreview: (changed: Session[] | null) => void;
	/** `movedIds` are the sessions a save moved, for the "moved" tag on home. */
	onClose: (movedIds?: string[]) => void;
}

/** A dot before a line the waiting change touches. */
function Fresh() {
	const dark = useColorScheme().isDarkColorScheme;
	return (
		<View
			testID="edit.fresh"
			style={{
				position: "absolute",
				left: 20,
				top: -2,
				width: 8,
				height: 8,
				borderRadius: 4,
				backgroundColor: token(dark, "bar"),
				borderWidth: 2,
				borderColor: token(dark, "background"),
			}}
		/>
	);
}

/**
 * The item sheet: what the session is, one line to change it, and what the server says that does. Save writes it,
 * Cancel drops it. The phone never places a session itself (mockups/app.html `openEdit`).
 */
export function EditSheet(props: EditSheetProps) {
	const dark = useColorScheme().isDarkColorScheme;
	const router = useRouter();
	const fields = useFieldSave(props.session);
	// The line builds on what was typed by hand, so it never reports or overwrites that.
	const s = useEditState({ ...props, session: fields.session });
	const ink = token(dark, "foreground");
	const hints = useMemo(
		() => editHints({ series: s.hintCtx.series, prep: s.hintCtx.prep, place: s.hintCtx.place, upcoming: s.hintCtx.upcoming, deadline: !!s.session.deadline }),
		[s.hintCtx.series, s.hintCtx.prep, s.hintCtx.place, s.hintCtx.upcoming, !!s.session.deadline],
	);
	const close = () => props.onClose();
	const today = format(zonedDate(props.now.toISOString(), props.tz), "yyyy-MM-dd");

	if (s.review)
		return (
			<EditReview
				title={s.session.title}
				changes={s.changes}
				repeat={s.repeatChanged ? t("{count} sessions", { count: s.repeatTotal }) : null}
				moved={s.moved}
				onBack={s.closeReview}
				onDiscard={s.discard}
				onSave={s.save}
				loading={s.loading}
			/>
		);

	return (
		<OverlaySheet onClose={close} soft>
			<InlineField
				value={fields.values.title}
				onChange={(v) => fields.set("title", v)}
				onBlur={() => {
					if (!fields.values.title.trim()) fields.restoreTitle();
				}}
				label={t("Title")}
				placeholder={t("Title")}
				maxLength={60}
				multiline
				style={{ fontFamily: "Geist-SemiBold", fontSize: 24, lineHeight: 28.8, letterSpacing: -0.24, paddingHorizontal: 4 }}
			/>
			<View testID="edit.when" style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, paddingHorizontal: 4 }}>
				<TypeBadge kind={s.kind} size="mini" />
				<T v="meta" w={s.fresh.when ? "semibold" : "medium"} style={[{ fontVariant: ["tabular-nums"], flex: 1 }, s.fresh.when ? { color: ink } : null]}>
					{whenText(s.session, props.tz, today)}
				</T>
				{s.fresh.when ? <Fresh /> : null}
			</View>

			<EditInfo
				info={s.info}
				kind={s.kind}
				fresh={s.fresh}
				onExams={() => {
					props.onClose();
					router.navigate("/(app)/exams" as never);
				}}
				edit={fields}
			/>
			{s.msg ? <EditMessage msg={s.msg} onKeepLate={s.late ? s.keepLate : undefined} disabled={!!s.loading} /> : null}

			<EditLine
				value={s.text}
				hints={hints}
				tz={props.tz}
				busy={!!s.loading}
				onType={(text, source) => {
					s.setSource(source);
					s.type(text);
				}}
				onSubmit={(text, source) => void s.submit(text, source)}
			/>

			{s.asking ? (
				<ScopeAsk picks={s.asking} onPick={s.removeScope} onKeep={s.keep} />
			) : s.pending ? (
				<EditPending sentence={s.pending.sentence} count={s.pending.count} onReview={s.openReview} onDiscard={s.discard} onSave={s.save} loading={s.loading} />
			) : (
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 }}>
					{s.kind === "lec" || s.kind === "exam" ? null : (
						<Button
							testID="edit.delete"
							variant="destructive"
							accessibilityLabel={t("Delete item")}
							style={{ width: 64, height: 64, paddingHorizontal: 0 }}
							disabled={!!s.loading}
							onPress={s.del}
						>
							<UiIcon name="trash" size={26} color={token(dark, "destructive")} />
						</Button>
					)}
					<Button testID="edit.close" variant="secondary" style={{ flex: 1 }} disabled={!!s.loading} onPress={close}>
						<Text>{t("Close")}</Text>
					</Button>
				</View>
			)}
		</OverlaySheet>
	);
}
