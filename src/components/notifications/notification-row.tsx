import { zonedDate } from "@/core";
import { type NotificationCategory, type NotificationDto, notificationCategory, notificationEventKind } from "@/shared";
import { memo, useCallback, useRef, useState } from "react";
import { Pressable, View } from "react-native";
// `react-native-gesture-handler/Swipeable` (JS-thread) was removed entirely
// in gesture-handler v3 (bumped for SDK 58) -- only the Reanimated-driven
// version remains, under its own subpath.
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { T } from "@/components/home/t";
import { RefreshCw, Trash2 } from "@/components/Icons";
import { Button } from "@/components/ui/button";
import { Check } from "@/components/ui/panel";
import { Text } from "@/components/ui/text";
import { type Kind, TypeBadge } from "@/components/ui/type-badge";
import { useLanguage } from "@/hooks/use-language";
import { format, t } from "@/lib/i18n";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** Spelled out "due" or "at" label off eventEndsAt */
function eventTimeLabel(notification: NotificationDto, tz: string): string | null {
	// A group's end is its representative's, not the group's own due date.
	if (!notification.eventEndsAt || notification.eventName.includes(".group_")) return null;
	try {
		const at = zonedDate(notification.eventEndsAt, tz);
		const category = notificationCategory(notification.eventName);
		if (category === "ASSIGNMENT") return t("due {date}", { date: format(at, "d/M") });
		// Lectures repeat weekly, so the weekday reads better than a date.
		if (category === "LECTURE") return format(at, "EEE, HH:mm");
		return format(at, "d/M, HH:mm");
	} catch {
		return null;
	}
}

/** Mockup kind of each session category; anything else reads as a task. */
const BADGE_KIND: Partial<Record<NotificationCategory, Kind>> = {
	ASSIGNMENT: "asg",
	EXAM: "exam",
	LECTURE: "lec",
};

/** Swipe-left action: mint, like "Để sau" on a session row. */
function RightAction({ onPress, shown }: { onPress: () => void; shown: boolean }) {
	useLanguage();
	const dark = useColorScheme().isDarkColorScheme;
	return (
		<Pressable
			onPress={onPress}
			style={{ width: 84, alignItems: "center", justifyContent: "center", gap: 4, backgroundColor: token(dark, "mint"), opacity: shown ? 1 : 0 }}
		>
			<Trash2 size={24} color={token(dark, "mintForeground")} />
			<T v="meta" w="semibold" style={{ color: token(dark, "mintForeground") }}>
				{t("Dismiss")}
			</T>
		</Pressable>
	);
}

/**
 * One inbox row. Memoized, so a list update re-renders only the rows that changed.
 * Callbacks take the notification (or its id), so the parent can pass stable references.
 * An opaque card, not glass: the swipe action sits behind it.
 */
export const NotificationRowItem = memo(function NotificationRowItem({
	notification,
	tz,
	offline,
	isSelecting,
	isSelected,
	onOpen,
	onHold,
	onDismiss,
	rescheduling,
	onRescheduleAll,
	onUndo,
}: {
	notification: NotificationDto;
	tz: string;
	offline: boolean;
	isSelecting: boolean;
	isSelected: boolean;
	onOpen: (notification: NotificationDto) => void;
	/** Long press: starts selection with this row. */
	onHold: (notification: NotificationDto) => void;
	onDismiss: (id: string) => void;
	rescheduling: boolean;
	onRescheduleAll: (notification: NotificationDto) => void;
	onUndo: (notification: NotificationDto) => void;
}) {
	useLanguage();
	const swipeableRef = useRef<SwipeableMethods>(null);
	// The row is translucent glass, so the action behind it is drawn only while the row is dragged open.
	const [dragged, setDragged] = useState(false);
	const dark = useColorScheme().isDarkColorScheme;
	const when = eventTimeLabel(notification, tz);
	const category = notificationCategory(notification.eventName);
	const steward = notification.eventName === "steward.moved";
	const badgeKind: Kind = (steward && notification.sessionType === "ASSIGNMENT" ? "asg" : steward ? "study" : category && BADGE_KIND[category]) || "task";
	// Reschedule stamps `actionTakenAt` but keeps `conflictSessionIds`.
	const planId = notification.planId;
	const hasConflicts = !notification.actionTakenAt && (notification.conflictSessionIds?.length ?? 0) > 0;
	// Status leads the meta line: waiting on the user, or handled.
	const kind = notificationEventKind(notification.eventName);
	const status = hasConflicts ? "need" : kind === "CONFLICT" && notification.actionTakenAt ? "done" : notification.eventName === "prep.ready" ? "done" : null;
	const sub = [status ? (status === "need" ? t("Waiting on you") : t("Handled")) : null, notification.content, when].filter(Boolean).join(", ");

	const renderRightActions = useCallback(
		() => (
			<RightAction
				onPress={() => {
					swipeableRef.current?.close();
					onDismiss(notification.id);
				}}
				shown={dragged}
			/>
		),
		[notification.id, onDismiss, dragged],
	);

	// The panel clips the corners; the row is the mockups' `.lrow`.
	return (
		<Swipeable
			ref={swipeableRef}
			friction={2}
			overshootRight={false}
			rightThreshold={40}
			enabled={!isSelecting && !offline}
			renderRightActions={renderRightActions}
			onSwipeableOpenStartDrag={() => setDragged(true)}
			onSwipeableClose={() => setDragged(false)}
			onSwipeableOpen={() => onDismiss(notification.id)}
		>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: 12,
					minHeight: 72,
					paddingVertical: 10,
					paddingLeft: isSelecting ? 2 : 14,
					paddingRight: 12,
					backgroundColor: token(dark, "glass"),
				}}
			>
				{isSelecting ? <Check on={isSelected} onPress={() => onOpen(notification)} label={t("Select")} /> : null}
				<Pressable
					testID="notification.row"
					accessibilityRole="button"
					onPress={() => onOpen(notification)}
					onLongPress={() => onHold(notification)}
					style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 }}
				>
					<View style={{ width: 44, alignItems: "center" }}>
						<TypeBadge kind={badgeKind} size="mid" icon={steward && badgeKind === "study" ? "pencil" : undefined} />
					</View>
					<View style={{ flex: 1, minWidth: 0 }}>
						<T v="t3" style={{ flexShrink: 1 }}>
							{notification.title}
						</T>
						{sub ? <T v="meta">{sub}</T> : null}
					</View>
				</Pressable>
				{planId && !isSelecting && !offline ? (
					<Button variant="secondary" size="act" onPress={() => onUndo(notification)}>
						<Text>{t("Undo")}</Text>
					</Button>
				) : null}
				{hasConflicts && !isSelecting && !offline ? (
					<Button variant="secondary" size="act" onPress={() => onRescheduleAll(notification)} loading={rescheduling}>
						<RefreshCw size={24} color={token(dark, "foreground")} />
						<Text>{t("Reschedule")}</Text>
					</Button>
				) : null}
			</View>
		</Swipeable>
	);
});
