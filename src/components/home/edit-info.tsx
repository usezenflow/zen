import { EDIT_NOTE_MAX } from "@/shared";
import type { ReactNode } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { InlineField } from "@/components/home/inline-field";
import { T } from "@/components/home/t";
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
	prep: { title: string; done: number; total: number } | null;
	repeat: { days: string; done: number; total: number } | null;
}

const ROW_INPUT = { fontFamily: "Geist-Medium", fontSize: 17, lineHeight: 23.8 } as const;
const isUrl = (s: string) => /^https?:\/\//.test(s);
/** A ring of `done` of `total`, with the count beside it (mockups `.prog`). */
function Progress({ done, total, label }: { done: number; total: number; label: string }) {
	const dark = useColorScheme().isDarkColorScheme;
	const bar = token(dark, "bar");
	const c = 2 * Math.PI * 9;
	return (
		<View accessible accessibilityLabel={label} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48 }}>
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
					strokeDasharray={`${(c * done) / Math.max(1, total)} ${c}`}
					transform="rotate(-90 12 12)"
				/>
			</Svg>
			<T size={17} lh={23.8} w="bold" style={{ fontVariant: ["tabular-nums"] }}>
				{done}/{total}
			</T>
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
			<View style={{ marginTop: lead ? 13 : 12, width: 24, alignItems: "center" }}>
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
			<T key={i} size={17} lh={23.8} w={r.bold ? "bold" : "medium"}>
				{r.text}
			</T>
		));
	return (
		<ScrollView nestedScrollEnabled style={{ maxHeight: 228, flexGrow: 0 }} showsVerticalScrollIndicator={false}>
			{blocks.map((b, i) =>
				b.kind === "p" ? (
					<T key={i} size={17} lh={23.8} style={{ marginTop: blocks[i - 1]?.kind === "p" ? 4 : 0 }}>
						{runs(b.runs)}
					</T>
				) : (
					<View key={i} style={{ marginTop: 4, paddingLeft: 20 }}>
						{b.items.map((item, n) => (
							<View key={n} style={{ flexDirection: "row" }}>
								<T size={17} lh={23.8} style={{ position: "absolute", left: -20, width: 16, textAlign: "right" }}>
									{b.ordered ? `${n + 1}.` : "•"}
								</T>
								<T size={17} lh={23.8} style={{ flex: 1 }}>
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
}: {
	info: EditInfoData;
	fresh: { due?: boolean; repeat?: boolean };
	kind: Kind;
	edit?: {
		values: Record<"location" | "note", string>;
		set: (field: "location" | "note", text: string) => void;
	};
	/** An exam's sheet links to every exam. */
	onExams?: () => void;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const rows: ReactNode[] = [];
	// A synced room reads "Room", the student's own place reads as typed.
	const own = kind === "task" || kind === "study";
	const text = (s: string, on?: boolean, lines?: number) => (
		<T size={17} lh={23.8} w={on ? "semibold" : "medium"} numberOfLines={lines}>
			{s}
		</T>
	);
	const place = (edit ? edit.values.location : info.place) ?? "";
	const placeText = place ? (
		isUrl(place) ? (
			<Pressable accessibilityRole="link" onPress={() => void Linking.openURL(place)} style={{ minHeight: 24 }}>
				<T size={17} lh={23.8} w="semibold" numberOfLines={1} style={{ color: token(dark, "kindLecInk"), textDecorationLine: "underline" }}>
					{kind === "lec" ? t("Join online class") : new URL(place).host}
				</T>
			</Pressable>
		) : (
			text(own ? place : t("Room {room}", { room: place }), false, 1)
		)
	) : null;
	if (edit || place)
		rows.push(
			<Line key="place" testID="edit.info.place" icon={place && isUrl(place) ? "link" : "pin"}>
				{edit ? (
					<InlineField
						value={place}
						onChange={(v) => edit.set("location", v)}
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
	if (info.prep)
		rows.push(
			<Line
				key="prep"
				testID="edit.info.prep"
				lead={<TypeBadge kind="exam" size="mini" />}
				end={<Progress done={info.prep.done} total={info.prep.total} label={t("{done}/{total} sessions", { done: info.prep.done, total: info.prep.total })} />}
			>
				{text(info.prep.title)}
			</Line>,
		);
	if (info.repeat)
		rows.push(
			<Line
				key="repeat"
				testID="edit.info.repeat"
				icon="repeat"
				fresh={fresh.repeat}
				end={
					<Progress
						done={info.repeat.done}
						total={info.repeat.total}
						label={t("{done}/{total} sessions", { done: info.repeat.done, total: info.repeat.total })}
					/>
				}
			>
				{text(t("Weekly {days}", { days: info.repeat.days }), fresh.repeat)}
			</Line>,
		);
	if (info.due)
		rows.push(
			<Line key="due" testID="edit.info.due" icon="later" fresh={fresh.due}>
				{text(info.due, fresh.due)}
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
			<Pressable key="exams" accessibilityRole="link" onPress={onExams}>
				<Line
					testID="edit.info.exams"
					icon="week"
					end={
						<View style={{ minHeight: 48, justifyContent: "center", paddingRight: 16 }}>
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
		</View>
	) : null;
}
