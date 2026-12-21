import { SESSION_TONES, SESSION_TYPE_TONE } from "@/core";
import { type NotificationCategory, type NotificationEventKind, notificationCategory, notificationEventKind, type SessionType } from "@/shared";
import { TYPE_ICON } from "@/components/calendar/session-type-badge";
import {
	AlertTriangle,
	Bell,
	CalendarX,
	CheckCircle,
	ClipboardList,
	GraduationCap,
	type IconComponent,
	Notebook,
	Pencil,
	RefreshCw,
	Trash2,
} from "@/components/Icons";
import type { IconName } from "@/components/palette/icons";
import type { ToastAccent } from "@/components/ui/toast";
import { t } from "./i18n";

/** Which session type a category stands for; its colour and icon come from that type. */
const CATEGORY_TYPE: Partial<Record<NotificationCategory, SessionType>> = {
	ASSIGNMENT: "ASSIGNMENT",
	EXAM: "EXAM",
	LECTURE: "LECTURE",
	PLAN: "TASK",
};

/** Toast icon of each type. Holidays have no category, so no twin. */
const TYPE_ICON_TOAST: Partial<Record<SessionType, IconComponent>> = {
	TASK: Pencil,
	ASSIGNMENT: ClipboardList,
	EXAM: Notebook,
	LECTURE: GraduationCap,
	DND: CalendarX,
};

/** Event kinds that override the glyph: done, changed, removed, conflict. */
const KIND_VISUAL: Partial<Record<NotificationEventKind, { name: IconName; icon: IconComponent; type: SessionType }>> = {
	COMPLETED: { name: "check", icon: CheckCircle, type: "TASK" },
	UPDATED: { name: "replan", icon: RefreshCw, type: "TASK" },
	REMOVED: { name: "trash", icon: Trash2, type: "DND" },
	CONFLICT: { name: "warn", icon: AlertTriangle, type: "TASK" },
};

export const CATEGORY_LABEL: Record<NotificationCategory, string> = {
	get ASSIGNMENT() {
		return t("LMS Assignment");
	},
	get EXAM() {
		return t("Exam");
	},
	get LECTURE() {
		return t("Timetable");
	},
	get PLAN() {
		return t("Plan");
	},
};

/**
 * Glyph and colour for a notification. A session category takes its type's
 * icon and tone, the same as the calendar block; a kind (done, changed,
 * removed, conflict) overrides the glyph.
 */
export function notificationVisual(
	eventName: string,
	_linkedType: SessionType | null = null,
): {
	name: IconName;
	Icon: IconComponent;
	label: string;
	/** Solid brand tone; the row tints it for the tile wash. */
	base: { light: string; dark: string };
	/** Glyph colour per scheme, readable on the tile wash. */
	ink: { light: string; dark: string };
	accent: ToastAccent;
} {
	const category = notificationCategory(eventName);
	const kind = notificationEventKind(eventName);
	const kindVisual = KIND_VISUAL[kind];
	if (kindVisual) {
		const { base, ink } = SESSION_TONES[SESSION_TYPE_TONE[kindVisual.type]];
		const label = kind === "CONFLICT" ? t("{category} conflict", { category: CATEGORY_LABEL[category] }) : CATEGORY_LABEL[category];
		return { name: kindVisual.name, Icon: kindVisual.icon, label, base, ink, accent: ink };
	}
	const type = CATEGORY_TYPE[category] ?? "TASK";
	const { base, ink } = SESSION_TONES[SESSION_TYPE_TONE[type]];
	return {
		name: TYPE_ICON[type],
		Icon: TYPE_ICON_TOAST[type] ?? Bell,
		label: CATEGORY_LABEL[category],
		base,
		ink,
		accent: ink,
	};
}

/** `icon` + `accent` for a notification's toast. Tolerates a missing or
 * unrecognized eventName (an older push payload) with a generic bell. */
export function notificationToastVisual(
	eventName: string | undefined,
	linkedType: SessionType | null = null,
): {
	icon: IconComponent;
	accent: ToastAccent;
} {
	try {
		if (eventName) {
			const { Icon, accent } = notificationVisual(eventName, linkedType);
			return { icon: Icon, accent };
		}
	} catch {
		// Unrecognized eventName — fall through to the bell.
	}
	return { icon: Bell, accent: SESSION_TONES.task.ink };
}
