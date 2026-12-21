import { HOLIDAY_ART, type Scheme, SESSION_TONES, SESSION_TYPE_META, SESSION_TYPE_TONE, TITLE_ART } from "@/core";
import { holidayKind, type SessionType, titleKind } from "@/shared";
import { View } from "react-native";
import { HolidayGlyph } from "@/components/calendar/holiday-art";
import { TitleGlyph } from "@/components/calendar/title-art";
import { Ico, type IconName } from "@/components/palette/icons";
import { Text } from "@/components/ui/text";
import { t } from "@/lib/i18n";
import { tint } from "@/lib/palette/theme";
import { isLink } from "@/lib/session-sheet";
import { useColorScheme } from "@/lib/useColorScheme";

/** Icon of each session type. */
/** The one icon per session type, shared by the calendar, the agent, the sheet and the inbox. */
export const TYPE_ICON: Record<SessionType, IconName> = {
	TASK: "penTask",
	ASSIGNMENT: "file",
	EXAM: "exam",
	LECTURE: "cap",
	DND: "calendarX",
	HOLIDAY: "sparkles",
};

/** Hue of each session type; red is never a type colour. */
/** The calendar's tone for each type, so the sheet matches the block it opened from. */
export const TYPE_HUE: Record<SessionType, Record<Scheme, string>> = {
	TASK: SESSION_TONES[SESSION_TYPE_TONE.TASK].base,
	ASSIGNMENT: SESSION_TONES[SESSION_TYPE_TONE.ASSIGNMENT].base,
	EXAM: SESSION_TONES[SESSION_TYPE_TONE.EXAM].base,
	LECTURE: SESSION_TONES[SESSION_TYPE_TONE.LECTURE].base,
	DND: SESSION_TONES[SESSION_TYPE_TONE.DND].base,
	HOLIDAY: SESSION_TONES[SESSION_TYPE_TONE.HOLIDAY].base,
};

/** The colours of a session: its holiday or title kind's own tone and ink, else its type's. */
export function sessionColors(type: SessionType, title: string | undefined, dark: boolean): { hue: string; ink: string } {
	const kind = type === "HOLIDAY" ? null : titleKind(type, title ?? "");
	const art = type === "HOLIDAY" ? HOLIDAY_ART[holidayKind(title ?? "")] : kind ? TITLE_ART[kind] : null;
	if (art) return { hue: art.tone, ink: dark ? art.inkDark : art.ink };
	const tone = SESSION_TONES[SESSION_TYPE_TONE[type]];
	return { hue: tone.base[dark ? "dark" : "light"], ink: tone.ink[dark ? "dark" : "light"] };
}

/** A session's icon: the holiday glyph on a holiday, the title kind's glyph when the title matches, else the type icon. */
export function SessionIcon({ type, title, size, color, stroke }: { type: SessionType; title?: string; size: number; color: string; stroke?: number }) {
	if (type === "HOLIDAY") return <HolidayGlyph kind={holidayKind(title ?? "")} size={size} stroke={stroke ?? 1.7} color={color} />;
	const kind = titleKind(type, title ?? "");
	if (kind) return <TitleGlyph kind={kind} size={size} stroke={stroke ?? 1.7} color={color} />;
	return <Ico name={TYPE_ICON[type]} size={size} color={color} stroke={stroke} />;
}

/** The type of a session as a chip: its icon in the type's hue, then the label. */
export function SessionTypeBadge({ type, title }: { type: SessionType; title?: string }) {
	const dark = useColorScheme().isDarkColorScheme;
	const { hue, ink } = sessionColors(type, title, dark);
	return (
		<View
			testID="session-type-badge"
			className="flex-row items-center gap-1.5 self-start rounded-full pl-2.5 pr-3 py-1"
			style={{ backgroundColor: tint(hue, 0.22) }}
		>
			<View className="size-5 items-center justify-center rounded-full" style={{ backgroundColor: tint(hue, 0.25) }}>
				<SessionIcon type={type} title={title} size={12} color={ink} stroke={2.4} />
			</View>
			<Text className="text-[13px] font-bold" style={{ color: ink }}>
				{t(SESSION_TYPE_META[type].label)}
			</Text>
		</View>
	);
}

/** The room of a lecture or exam, as a pin chip in the type's hue. Nothing for other types, an empty place or a link. */
export function LocationChip({ place, type }: { place: string | null | undefined; type: SessionType }) {
	const dark = useColorScheme().isDarkColorScheme;
	const text = place?.trim();
	if (!text || isLink(text) || (type !== "LECTURE" && type !== "EXAM")) return null;
	const hue = TYPE_HUE[type][dark ? "dark" : "light"];
	const ink = SESSION_TONES[SESSION_TYPE_TONE[type]].ink[dark ? "dark" : "light"];
	return (
		<View
			testID="session-location-chip"
			className="min-w-0 shrink flex-row items-center gap-1 rounded-full px-2 py-0"
			style={{ backgroundColor: tint(hue, 0.2), height: 22 }}
		>
			<Ico name="pin" size={11} color={ink} />
			<Text numberOfLines={1} className="shrink text-[11.5px] font-bold" style={{ color: ink }}>
				{text}
			</Text>
		</View>
	);
}
