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
import { Button, DANGER_FILL } from "@/components/ui/button";
import { Check } from "@/components/ui/panel";
import { Text } from "@/components/ui/text";
import { type Kind, TypeBadge } from "@/components/ui/type-badge";
import { useLanguage } from "@/hooks/use-language";
import { format, t, weekdayShort } from "@/lib/i18n";
import { NOTICE } from "@/lib/notification-visual";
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
		if (category === "LECTURE") return `${weekdayShort(at)} ${format(at, "HH:mm")}`;
		return `${format(at, "d/M")} ${format(at, "HH:mm")}`;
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

/** Swipe-left action, on the delete tint of a session row. */
function RightAction({ onPress, shown }: { onPress: () => void; shown: boolean }) {
	useLanguage();
	const dark = useColorScheme().isDarkColorScheme;
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole="button"
			className={`active:opacity-70 ${DANGER_FILL}`}
			style={{ minWidth: 84, paddingHorizontal: 8, alignItems: "center", justifyContent: "center", gap: 4, opacity: shown ? 1 : 0 }}
		>
			<Trash2 size={24} color={token(dark, "destructive")} />
			<T v="meta" w="semibold" style={{ color: token(dark, "destructive") }}>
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
	const notice = NOTICE.find(([prefix]) => notification.eventName.startsWith(prefix));
	const categoryKind: Kind = notice?.[1] ?? (category && BADGE_KIND[category]) ?? "task";
	// Reschedule stamps `actionTakenAt` but keeps `conflictSessionIds`.
	const planId = notification.planId;
	const hasConflicts = !notification.actionTakenAt && (notification.conflictSessionIds?.length ?? 0) > 0;
	// The badge says whether a clash waits on the user or is handled; the words are for screen readers.
	const handled = !hasConflicts && notificationEventKind(notification.eventName) === "CONFLICT" && !!notification.actionTakenAt;
	const badgeKind: Kind = hasConflicts ? "danger" : handled ? "study" : categoryKind;
	const badgeIcon = hasConflicts ? "warn" : handled ? "check" : notice?.[2];
	const status = hasConflicts ? t("Waiting on you") : handled ? t("Handled") : null;
	const sub = [when ? notification.content.replace(/\.$/, "") : notification.content, when].filter(Boolean).join(", ");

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
					paddingVertical: 14,
					paddingLeft: isSelecting ? 2 : 14,
					paddingRight: 12,
					// Solid while it slides, or the action shows through the glass.
					backgroundColor: token(dark, dragged ? "background" : "glass"),
				}}
			>
				{isSelecting ? (
					// The row itself reads as the checkbox.
					<View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
						<Check on={isSelected} onPress={() => onOpen(notification)} label={notification.title} />
					</View>
				) : null}
				<View style={{ flex: 1, minWidth: 0 }}>
				<Pressable
					testID="notification.row"
					accessibilityRole={isSelecting ? "checkbox" : "button"}
					accessibilityLabel={[notification.readAt ? null : t("Unread"), notification.title, status, sub].filter(Boolean).join(", ")}
					accessibilityState={isSelecting ? { checked: isSelected } : undefined}
					accessibilityActions={isSelecting ? [] : [{ name: "dismiss", label: t("Dismiss") }]}
					onAccessibilityAction={() => onDismiss(notification.id)}
					className="active:opacity-70"
					onPress={() => onOpen(notification)}
					onLongPress={() => onHold(notification)}
					style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 }}
				>
					<View style={{ width: 44, alignItems: "center" }}>
						<TypeBadge kind={badgeKind} size="mid" icon={badgeIcon} />
					</View>
					<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
						{/* One weight for both: a read title steps back by colour. */}
						<T v="t3" w="medium" className={notification.readAt ? "text-muted-foreground" : undefined}>
							{notification.title}
						</T>
						{sub ? <T v="meta">{sub}</T> : null}
					</View>
				</Pressable>
				{(planId || hasConflicts) && !isSelecting && !offline ? (
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8, marginLeft: 56 }}>
				{planId ? (
					<Button variant="secondary" size="act" onPress={() => onUndo(notification)}>
						<Text>{t("Undo")}</Text>
					</Button>
				) : null}
				{hasConflicts ? (
					<Button variant="secondary" size="act" onPress={() => onRescheduleAll(notification)} loading={rescheduling}>
						<RefreshCw size={24} color={token(dark, "foreground")} />
						<Text>{t("Reschedule")}</Text>
					</Button>
				) : null}
				</View>
				) : null}
				</View>
			</View>
		</Swipeable>
	);
});
