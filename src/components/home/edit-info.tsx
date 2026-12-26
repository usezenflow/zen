import { EDIT_NOTE_MAX } from "@/shared";
import type { ReactNode } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { InlineField } from "@/components/home/inline-field";
import { T, typeStyle } from "@/components/home/t";
import { UiIcon, type UiIconName } from "@/components/Icons";
import { Panel } from "@/components/ui/panel";
import { type Kind, TypeBadge } from "@/components/ui/type-badge";
import { type NoteBlock, noteBlocks } from "@/lib/home/edit-note";
import { t } from "@/lib/i18n";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

export interface EditInfoData {
	place: string | null;
	note: string | null;
	due: string | null;
	prep: { title: string; kind?: Kind; done: number; total: number } | null;
	repeat: { text: string; span: string; done: number; total: number } | null;
}

const ROW_INPUT = typeStyle("body");
/** The first line of a row text: the icon is centred on it at any size. */
const FIRST_LINE = typeStyle("body").lineHeight;
const isUrl = (s: string) => /^https?:\/\//.test(s);
/** The host of a link; a link still being typed ("https://") reads as it is. */
const hostOf = (s: string) => {
	try {
		return new URL(s).host;
	} catch {
		return s;
	}
};
/** A ring of `done` of `total`; the count is read aloud. Nothing before the first one is done. */
function Progress({ done, total }: { done: number; total: number }) {
	const dark = useColorScheme().isDarkColorScheme;
	if (!done || !total) return null;
	const bar = token(dark, "bar");
	const c = 2 * Math.PI * 9;
	return (
		<View
			accessible
			accessibilityRole="progressbar"
			accessibilityLabel={t("{done}/{total} sessions", { done, total })}
			style={{ minHeight: 48, justifyContent: "center" }}
		>
			<Svg width={24} height={24} viewBox="0 0 24 24">
				<Circle cx={12} cy={12} r={9} fill="none" stroke={bar} strokeOpacity={0.22} strokeWidth={3} />
				<Circle
					cx={12}
					cy={12}
					r={9}
					fill="none"
					stroke={bar}
					strokeWidth={3}
					strokeLinecap="round"
					strokeDasharray={`${(c * done) / total} ${c}`}
					transform="rotate(-90 12 12)"
				/>
			</Svg>
		</View>
	);
}

/** One line: a 24pt glyph, the text, and a trailing part. A changed line has a dot and heavier text (mockups `.dl.fresh`). */
function Line({
	icon,
	lead,
	fresh,
	testID,
	children,
	end,
}: {
	icon?: UiIconName;
	lead?: ReactNode;
	fresh?: boolean;
	testID: string;
	children: ReactNode;
	end?: ReactNode;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	return (
		<View testID={testID} style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 16 }}>
			<View style={{ marginTop: 12, height: FIRST_LINE, width: 24, alignItems: "center", justifyContent: "center" }}>
				{lead ?? (icon ? <UiIcon name={icon} size={24} color={token(dark, "mutedForeground")} /> : null)}
				{fresh ? (
					<View
						testID={`${testID}.fresh`}
						style={{
							position: "absolute",
							left: 18,
							top: -3,
							width: 8,
							height: 8,
							borderRadius: 4,
							backgroundColor: token(dark, "bar"),
							borderWidth: 2,
							borderColor: token(dark, "background"),
						}}
					/>
				) : null}
			</View>
			<View style={{ flex: 1, minWidth: 0, minHeight: 48, paddingVertical: 12 }}>{children}</View>
			{end}
		</View>
	);
}

/** The note's paragraphs, lists and bold, scrolling past 228pt (mockups `.dnote`). */
function Note({ blocks }: { blocks: NoteBlock[] }) {
	const runs = (rs: { text: string; bold: boolean }[]) =>
		rs.map((r, i) => (
			<T key={i} w={r.bold ? "semibold" : "medium"}>
				{r.text}
			</T>
		));
	return (
		<ScrollView nestedScrollEnabled style={{ maxHeight: 228, flexGrow: 0 }} showsVerticalScrollIndicator={false}>
			{blocks.map((b, i) =>
				b.kind === "p" ? (
					<T key={i} style={{ marginTop: blocks[i - 1]?.kind === "p" ? 4 : 0 }}>
						{runs(b.runs)}
					</T>
				) : (
					<View key={i} style={{ marginTop: 4 }}>
						{b.items.map((item, n) => (
							<View key={n} style={{ flexDirection: "row", gap: 4 }}>
								<T style={{ minWidth: b.ordered && b.items.length > 9 ? 26 : 16, textAlign: "right" }}>
									{b.ordered ? `${n + 1}.` : "•"}
								</T>
								<T style={{ flex: 1 }}>
									{runs(item)}
								</T>
							</View>
						))}
					</View>
				),
			)}
		</ScrollView>
	);
}

/** The rows of the item sheet: place, prep sittings, repeat, due, note. With `edit`, place and note are typed in place. */
export function EditInfo({
	info,
	fresh,
	kind,
	edit,
	onExams,
	onRepeat,
	repeatOpen = false,
	under,
}: {
	info: EditInfoData;
	fresh: { due?: boolean; repeat?: boolean };
	kind: Kind;
	edit?: {
		values: Record<"location" | "note", string>;
		set: (field: "location" | "note", text: string) => void;
		/** The field was left: a repeating item asks how far the change goes. */
		ask: (field: "location" | "note") => boolean;
	};
	/** Opens the repeat's days, end and time under its row. */
	onRepeat?: () => void;
	repeatOpen?: boolean;
	/** Drops open right under the rows: the question a changed place or note asks. */
	under?: ReactNode;
	/** An exam's sheet links to every exam. */
	onExams?: () => void;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const rows: ReactNode[] = [];
	// A synced room reads "Room", the student's own place reads as typed.
	const own = kind === "task" || kind === "study";
	const text = (s: string, on?: boolean) => (
		<T w={on ? "semibold" : "medium"}>
			{s}
		</T>
	);
	const count = (n: number) => (
		<T v="meta" style={{ marginTop: 2 }}>
			{t("{count} sessions", { count: n })}
		</T>
	);
	const place = (edit ? edit.values.location : info.place) ?? "";
	const placeText = place ? (
		isUrl(place) ? (
			<Pressable accessibilityRole="link" onPress={() => void Linking.openURL(place).catch(() => {})} hitSlop={12} className="active:opacity-70" style={{ minHeight: 24, alignSelf: "flex-start" }}>
				<T w="semibold" numberOfLines={1} style={{ color: token(dark, "kindLecInk"), textDecorationLine: "underline" }}>
					{kind === "lec" ? t("Join online class") : hostOf(place)}
				</T>
			</Pressable>
		) : (
			text(own ? place : t("Room {room}", { room: place }))
		)
	) : null;
	if (edit || place)
		rows.push(
			<Line key="place" testID="edit.info.place" icon={place && isUrl(place) ? "link" : "pin"}>
				{edit ? (
					<InlineField
						value={place}
						onChange={(v) => edit.set("location", v)}
						onBlur={() => edit.ask("location")}
						label={t("Edit place")}
						placeholder={t("Add place")}
						maxLength={200}
						style={ROW_INPUT}
						display={placeText}
					/>
				) : (
					placeText
				)}
			</Line>,
		);
	// The due row names the event; a plan of several sittings also shows how far it is.
	if (info.prep && (!info.due || info.prep.total > 1))
		rows.push(
			<Line
				key="prep"
				testID="edit.info.prep"
				lead={<TypeBadge kind={info.prep.kind ?? "exam"} size="mini" />}
				end={<Progress done={info.prep.done} total={info.prep.total} />}
			>
				{text(info.prep.title)}
				{count(info.prep.total)}
			</Line>,
		);
	if (info.repeat) {
		const { text: rule, span, done, total } = info.repeat;
		const line = (
			<Line
				key="repeat"
				testID="edit.info.repeat"
				icon="repeat"
				fresh={fresh.repeat}
				end={
					onRepeat ? (
						<View style={{ minHeight: 48, justifyContent: "center", transform: [{ rotate: repeatOpen ? "180deg" : "0deg" }] }}>
							<UiIcon name="down" size={24} color={token(dark, "mutedForeground")} />
						</View>
					) : (
						<Progress done={done} total={total} />
					)
				}
			>
				{text(rule, fresh.repeat)}
				<T v="meta" style={{ marginTop: 2 }}>
					{span}
				</T>
			</Line>
		);
		rows.push(
			onRepeat ? (
				<Pressable
					key="repeat"
					testID="edit.repeat"
					accessibilityRole="button"
					accessibilityLabel={`${t("Change the repeat")}, ${rule}, ${span}`}
					accessibilityState={{ expanded: repeatOpen }}
					onPress={onRepeat}
					className="active:opacity-70"
				>
					{line}
				</Pressable>
			) : (
				line
			),
		);
	}
	if (info.due)
		rows.push(
			<Line key="due" testID="edit.info.due" icon="later" fresh={fresh.due}>
				{text(info.due, fresh.due)}
				{info.prep ? (
					<T v="meta" style={{ marginTop: 2 }}>
						{info.prep.title}
					</T>
				) : null}
			</Line>,
		);
	const note = (edit ? edit.values.note : info.note) ?? "";
	if (edit || note)
		rows.push(
			<Line key="note" testID="edit.info.note" icon="page">
				{edit ? (
					<InlineField
						value={note}
						onChange={(v) => edit.set("note", v)}
						onBlur={() => edit.ask("note")}
						label={t("Edit note")}
						placeholder={t("Add note")}
						maxLength={EDIT_NOTE_MAX}
						multiline
						style={ROW_INPUT}
						display={<Note blocks={noteBlocks(note)} />}
					/>
				) : (
					<Note blocks={noteBlocks(note)} />
				)}
			</Line>,
		);
	if (kind === "exam" && onExams)
		rows.push(
			<Pressable key="exams" accessibilityRole="link" onPress={onExams} className="active:opacity-70">
				<Line
					testID="edit.info.exams"
					icon="week"
					end={
						<View style={{ minHeight: 48, justifyContent: "center" }}>
							<UiIcon name="right" size={24} color={token(dark, "mutedForeground")} />
						</View>
					}
				>
					{text(t("All exams"))}
				</Line>
			</Pressable>,
		);
	return rows.length ? (
		<View style={{ marginTop: 12 }}>
			<Panel testID="edit.info">{rows}</Panel>
			{under}
		</View>
	) : null;
}
