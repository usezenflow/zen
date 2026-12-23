import { createElement } from "react";
import { SESSION_TONES, SESSION_TYPE_TONE } from "@/core";
import { type NotificationCategory, type NotificationEventKind, notificationCategory, notificationEventKind, type SessionType } from "@/shared";
import { AlertTriangle, Bell, CheckCircle, type IconComponent, RefreshCw, Trash2, UiIcon, type UiIconName } from "@/components/Icons";
import type { ToastAccent } from "@/components/ui/toast";
import type { Kind } from "@/components/ui/type-badge";
import { t } from "./i18n";

/** Which session type a category stands for; its colour comes from that type. */
const CATEGORY_TYPE: Partial<Record<NotificationCategory, SessionType>> = {
	ASSIGNMENT: "ASSIGNMENT",
	EXAM: "EXAM",
	LECTURE: "LECTURE",
	PLAN: "TASK",
};

/** The glyph of each session category, the one the inbox row draws for its kind. */
const CATEGORY_GLYPH: Partial<Record<NotificationCategory, UiIconName>> = {
	ASSIGNMENT: "page",
	EXAM: "cap",
	LECTURE: "book",
	PLAN: "list",
};

/** Notices that are not about one class, exam or assignment: each says its own subject. The inbox row and the toast both draw from it. */
export const NOTICE: [prefix: string, kind: Kind, icon: UiIconName][] = [
	["login.refused", "danger", "key"],
	["marks.", "study", "chart"],
	["fees.", "task", "card"],
	["prep.", "study", "pencil"],
	["timetable.", "lec", "book"],
	["sync_", "study", "week"],
	["steward.", "study", "week"],
];

/** Event kinds that override the glyph: done, changed, removed, conflict. */
const KIND_VISUAL: Partial<Record<NotificationEventKind, { icon: IconComponent; type: SessionType }>> = {
	COMPLETED: { icon: CheckCircle, type: "TASK" },
	UPDATED: { icon: RefreshCw, type: "TASK" },
	REMOVED: { icon: Trash2, type: "DND" },
	CONFLICT: { icon: AlertTriangle, type: "TASK" },
};

const glyphs = new Map<UiIconName, IconComponent>();
/** A UiIcon by name as a toast icon. Cached, so each name keeps one component identity. */
function uiGlyph(name: UiIconName): IconComponent {
	let Glyph = glyphs.get(name);
	if (!Glyph) {
		const Named: IconComponent = (props) => createElement(UiIcon, { ...props, name });
		(Named as { displayName?: string }).displayName = `UiGlyph(${name})`;
		Glyph = Named;
		glyphs.set(name, Glyph);
	}
	return Glyph;
}

/** The screen a notice without a session is about; undefined when it has none. */
export function noticeHref(eventName: string | undefined): "/marks" | "/fees" | "/settings" | undefined {
	if (eventName === "marks.updated") return "/marks";
	if (eventName === "fees.owed") return "/fees";
	return eventName === "login.refused" ? "/settings" : undefined;
}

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
 * Glyph and colour for a notification. A notice takes its own glyph, a session
 * category takes its kind's glyph (the same as the inbox row); a kind (done,
 * changed, removed, conflict) overrides both.
 */
export function notificationVisual(
	eventName: string,
	_linkedType: SessionType | null = null,
): {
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
	const notice = NOTICE.find(([prefix]) => eventName.startsWith(prefix));
	const kindVisual = notice ? undefined : KIND_VISUAL[kind];
	if (kindVisual) {
		const { base, ink } = SESSION_TONES[SESSION_TYPE_TONE[kindVisual.type]];
		const label = kind === "CONFLICT" ? t("{category} conflict", { category: CATEGORY_LABEL[category] }) : CATEGORY_LABEL[category];
		return { Icon: kindVisual.icon, label, base, ink, accent: ink };
	}
	const type = CATEGORY_TYPE[category] ?? "TASK";
	const { base, ink } = SESSION_TONES[SESSION_TYPE_TONE[type]];
	const glyph = notice?.[2] ?? CATEGORY_GLYPH[category] ?? "list";
	return { Icon: uiGlyph(glyph), label: CATEGORY_LABEL[category], base, ink, accent: ink };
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
