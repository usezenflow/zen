import type { NotificationDto } from "@/shared";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { startTransition, useCallback, useEffect, useMemo, useState } from "react";
import { BackHandler, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { create } from "zustand";
import { listIntegrations } from "@/api/integrations";
import { undoPlan } from "@/api/tasks";
import { SpinKoi } from "@/components/brand/spin-koi";
import { EmptyMark, ErrorMark } from "@/components/brand/state-marks";
import { T } from "@/components/home/t";
import { Trash2 } from "@/components/Icons";
import { NotificationRowItem } from "@/components/notifications/notification-row";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Glass } from "@/components/ui/glass";
import { DayHead } from "@/components/ui/panel";
import { StateBlock } from "@/components/ui/state-block";
import { Text } from "@/components/ui/text";
import { Aurora } from "@/components/ui/glass-kit";
import { useToast } from "@/components/ui/toast";
import { BackHeader } from "@/components/ui/top-bar";
import { zonedDate } from "@/core";
import { isSameDay, startOfDay, subDays } from "date-fns";
import { useAfterPaint } from "@/hooks/use-after-paint";
import { useDelayedLoading } from "@/hooks/use-delayed-loading";
import { useLanguage } from "@/hooks/use-language";
import { useNotificationsStore, viewSessionOnCalendar } from "@/hooks/use-notifications";
import { useOffline } from "@/hooks/use-offline";
import { useUserStore } from "@/hooks/use-user-store";
import { t, wdm } from "@/lib/i18n";
import { APPEAR, LEAVE, REFLOW } from "@/lib/motion";
import { navigateOnce, safeBack } from "@/lib/nav";
import { noticeHref } from "@/lib/notification-visual";
import { token } from "@/lib/palette/theme";
import { rescheduleWithToast } from "@/lib/reschedule-toast";
import { deferCommit, UNDO_WINDOW_MS } from "@/lib/undo";
import { useColorScheme } from "@/lib/useColorScheme";

/** Rows waiting out their Undo. Outside the screen, so closing and reopening it does not bring them back. */
const useGone = create<{ ids: ReadonlySet<string> }>(() => ({ ids: new Set() }));

/** Rows mounted per frame, so a long inbox never blocks one. */
// shortcut: every row still mounts in the end; virtualise if the inbox outgrows a few hundred.
const BATCH = 12;

/** Rows bucketed by the day they were sent, newest day first; "Today" for today, else the weekday and date. */
function dayGroups(items: NotificationDto[], tz: string, limit: number) {
	const today = startOfDay(zonedDate(new Date(), tz));
	const groups = new Map<number, { key: number; label: string; items: NotificationDto[] }>();
	for (const n of [...items].sort((a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt)).slice(0, limit)) {
		const day = startOfDay(zonedDate(n.sentAt, tz));
		const group = groups.get(day.getTime()) ?? { key: day.getTime(), label: isSameDay(day, today) ? t("Today") : isSameDay(day, subDays(today, 1)) ? t("Yesterday") : wdm(day), items: [] };
		group.items.push(n);
		groups.set(day.getTime(), group);
	}
	return [...groups.values()];
}

/**
 * The ingestion inbox: LMS / student-portal notifications (mockups `Thông báo`).
 * Tap opens the session; a hold on a row starts selection for delete-all.
 * Updates live over SSE, rich detail modal with Edit and View-on-calendar actions, and swipe-left to dismiss.
 */
export default function NotificationsScreen() {
	useLanguage();
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { toast } = useToast();
	const [reschedulingId, setReschedulingId] = useState<string | null>(null);
	const tz = useUserStore((state) => state.user?.timezone) || "UTC";

	const offline = useOffline();
	const [isSelecting, setIsSelecting] = useState(false);
	const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
	const [showClearAllConfirm, setShowClearAllConfirm] = useState(false);

	const stored = useNotificationsStore((state) => state.items);
	const gone = useGone((state) => state.ids);
	const items = useMemo(() => stored.filter((n) => !gone.has(n.id)), [stored, gone]);
	// Nothing can arrive with no account: the empty inbox then offers to connect one.
	const [unlinked, setUnlinked] = useState(false);
	useEffect(() => {
		listIntegrations().then((list) => setUnlinked(!list.some((i) => i.connected)), () => {});
	}, []);
	const dark = useColorScheme().isDarkColorScheme;
	const loading = useNotificationsStore((state) => state.loading);
	const painted = useAfterPaint();
	// The first frame is always the skeleton; only a slow fetch waits the delay.
	const slow = useDelayedLoading(loading);
	const showSkeleton = !painted || slow;
	const [limit, setLimit] = useState(BATCH);
	useEffect(() => {
		if (!painted || limit >= items.length) return;
		const id = requestAnimationFrame(() => startTransition(() => setLimit((n) => n + BATCH)));
		return () => cancelAnimationFrame(id);
	}, [painted, limit, items.length]);
	const groups = useMemo(() => dayGroups(items, tz, limit), [items, tz, limit]);
	const failed = useNotificationsStore((state) => state.failed);
	const refreshing = useNotificationsStore((state) => state.refreshing);
	const fetchNotifications = useNotificationsStore((state) => state.fetchNotifications);
	const dismissMany = useNotificationsStore((state) => state.dismissMany);
	const clearAll = useNotificationsStore((state) => state.clearAll);
	const markRead = useNotificationsStore((state) => state.markRead);
	const markUndone = useNotificationsStore((state) => state.markUndone);

	const toggleSelect = useCallback((id: string) => {
		void Haptics.selectionAsync();
		setSelectedIds((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	}, []);

	const holdRow = useCallback(
		(notification: NotificationDto) => {
			setIsSelecting(true);
			toggleSelect(notification.id);
		},
		[toggleSelect],
	);

	const openRow = useCallback(
		(notification: NotificationDto) => {
			if (isSelecting) {
				toggleSelect(notification.id);
				return;
			}
			if (!notification.readAt) {
				void markRead(notification.id);
			}
			const href = noticeHref(notification.eventName);
			if (href) {
				navigateOnce(() => router.push(href));
				return;
			}
			// Opens the session's day on the calendar; rows without one just mark read.
			if (notification.sessionId) {
				void viewSessionOnCalendar(notification.sessionId, router, toast, notification.id, notification.eventEndsAt ?? undefined);
			}
		},
		[isSelecting, markRead, toggleSelect, router, toast],
	);

	const handleRescheduleAll = useCallback(
		async (notification: NotificationDto) => {
			setReschedulingId(notification.id);
			await rescheduleWithToast(notification.id, toast);
			void fetchNotifications("refresh");
			setReschedulingId(null);
		},
		[fetchNotifications, toast],
	);

	const handleUndo = useCallback(
		async (notification: NotificationDto) => {
			if (!notification.planId) return;
			void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
			try {
				await undoPlan(notification.planId);
				markUndone(notification.id);
			} catch {
				toast({ title: t("Couldn't undo"), variant: "destructive", icon: "bell" });
			}
		},
		[markUndone, toast],
	);

	/** Hides the rows at once and deletes them when the undo window closes. */
	const removeWithUndo = useCallback(
		(ids: string[]) => {
			void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
			useGone.setState((s) => ({ ids: new Set([...s.ids, ...ids]) }));
			const restore = () => useGone.setState((s) => ({ ids: new Set([...s.ids].filter((id) => !ids.includes(id))) }));
			const cancel = deferCommit(async () => {
				try {
					// "Clear all" may have taken some of them already.
					const left = new Set(useNotificationsStore.getState().items.map((n) => n.id));
					await dismissMany(ids.filter((id) => left.has(id)));
				} catch {
					toast({ title: t("Couldn't delete notifications"), description: t("Try again in a moment."), variant: "destructive", icon: "trash" });
				}
				restore();
			});
			toast({
				title: ids.length > 1 ? t("Deleted {count} notifications", { count: ids.length }) : t("Notification deleted"),
				icon: "trash",
				duration: UNDO_WINDOW_MS,
				action: {
					label: t("Undo"),
					onPress: () => {
						cancel();
						restore();
					},
				},
			});
		},
		[dismissMany, toast],
	);
	const handleDismiss = useCallback((id: string) => removeWithUndo([id]), [removeWithUndo]);

	const handleDeleteSelected = () => {
		removeWithUndo([...selectedIds]);
		exitSelecting();
	};

	const handleConfirmClearAll = useCallback(async () => {
		setShowClearAllConfirm(false);
		setIsSelecting(false);
		setSelectedIds(new Set());
		void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
		try {
			await clearAll();
			toast(t("All notifications cleared"), "default", { icon: "bell" });
		} catch {
			toast({
				title: t("Couldn't clear notifications"),
				description: t("Try again in a moment."),
				variant: "destructive",
				icon: "bell",
			});
		}
	}, [clearAll, toast]);

	const allSelected = items.length > 0 && selectedIds.size === items.length;

	const exitSelecting = useCallback(() => {
		setIsSelecting(false);
		setSelectedIds(new Set());
	}, []);

	// Android back leaves selection first, then the screen.
	useEffect(() => {
		if (!isSelecting) return;
		const sub = BackHandler.addEventListener("hardwareBackPress", () => {
			exitSelecting();
			return true;
		});
		return () => sub.remove();
	}, [isSelecting, exitSelecting]);

	const handleSelectAll = useCallback(() => {
		void Haptics.selectionAsync();
		if (selectedIds.size === items.length) {
			setSelectedIds(new Set());
		} else {
			setSelectedIds(new Set(items.map((x) => x.id)));
		}
	}, [items, selectedIds.size]);

	return (
		<View className="flex-1 bg-background" style={{ paddingTop: insets.top + 4 }}>
			{/* Its own page colour and glow: see-through, it showed Home's text while it faded in. */}
			<Aurora />
			<View className="px-4">
				{isSelecting ? (
					<BackHeader
						title={selectedIds.size ? `${selectedIds.size} ${t("selected")}` : t("Notifications")}
						backLabel={t("Cancel selection")}
						onBack={exitSelecting}
						end={
							<Button variant="secondary" size="sm" onPress={handleSelectAll}>
								<Text>{allSelected ? t("Deselect all") : t("Select all")}</Text>
							</Button>
						}
					/>
				) : (
					<BackHeader title={t("Notifications")} backLabel={t("Back")} onBack={() => safeBack(router)} />
				)}
			</View>

			{showSkeleton ? (
				<Animated.View exiting={LEAVE} style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
					<SpinKoi size={72} />
				</Animated.View>
			) : (
				<Animated.View entering={APPEAR} style={{ flex: 1 }}>
				<ScrollView
					refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchNotifications("refresh")} />}
					contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 24 }}
				>
					{failed && items.length ? (
						<View className="mb-3">
							<Banner
								icon="warn"
								kind="danger"
								title={t("Couldn't load")}
								body={t("Zenflow is having trouble. Try again shortly.")}
								action={t("Try again")}
								onAction={() => void fetchNotifications("refresh")}
							/>
						</View>
					) : null}
					{items.length ? (
						groups.map((group) => (
							<Animated.View key={group.key} exiting={LEAVE} layout={REFLOW}>
								<DayHead name={group.label} />
								{/* Not Panel: it keys rows by position, so a dismissed row could not leave on its own. */}
								<Glass radius={28} style={{ overflow: "hidden" }}>
									{group.items.map((notification, i) => (
										<Animated.View key={notification.id} exiting={LEAVE} layout={REFLOW}>
											{i ? <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1, backgroundColor: token(dark, "line") }} /> : null}
											<NotificationRowItem
										key={notification.id}
										notification={notification}
										tz={tz}
										offline={offline}
										isSelecting={isSelecting}
										isSelected={selectedIds.has(notification.id)}
										onOpen={openRow}
										onHold={holdRow}
										onDismiss={handleDismiss}
										rescheduling={reschedulingId === notification.id}
										onRescheduleAll={handleRescheduleAll}
										onUndo={handleUndo}
									/>
										</Animated.View>
									))}
								</Glass>
							</Animated.View>
						))
) : failed ? (
						<View className="mt-3">
							<StateBlock
								testID="notifications.state"
								mark={<ErrorMark size={64} />}
								title={t("Couldn't load")}
								text={t("Zenflow is having trouble. Try again shortly.")}
								action={{ label: t("Try again"), onPress: () => void fetchNotifications("refresh") }}
							/>
						</View>
					) : loading ? null : (
						<View className="mt-3">
							<StateBlock testID="notifications.state" mark={<EmptyMark size={64} />} title={t("No notifications yet")} text={t("Changes from LMS and Online show up here")}
								action={unlinked ? { label: t("Connect Online"), onPress: () => router.push("/settings?focus=dlu" as never) } : undefined}
							/>
						</View>
					)}
				</ScrollView>
				</Animated.View>
			)}

			{isSelecting && (
				<Animated.View entering={APPEAR} exiting={LEAVE} style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: Math.max(insets.bottom - 8, 16) }}>
					<Button
						variant="destructive"
						className="w-full"
						disabled={selectedIds.size === 0}
						onPress={allSelected ? () => setShowClearAllConfirm(true) : handleDeleteSelected}
						accessibilityLabel={t("Delete selected")}
					>
						<Trash2 size={24} className="text-destructive" />
						<Text>{selectedIds.size ? t("Delete {count}", { count: selectedIds.size }) : t("Delete")}</Text>
					</Button>
				</Animated.View>
			)}

			{showClearAllConfirm && (
				<Modal visible transparent animationType="fade" onRequestClose={() => setShowClearAllConfirm(false)}>
					<View className="flex-1 items-center justify-center px-5" style={{ backgroundColor: token(dark, "scrim") }}>
						<Pressable accessibilityRole="button" accessibilityLabel={t("Cancel")} onPress={() => setShowClearAllConfirm(false)} style={StyleSheet.absoluteFill} />
						<Glass radius={28} tint={token(dark, "sheet")} className="w-full max-w-[384px] gap-3 p-6">
							<T v="t3">{t("Clear all notifications?")}</T>
							<T v="meta">{t("Every notification will be removed for good. This can't be undone.")}</T>
							<View className="mt-3 gap-3">
								<Button variant="destructiveSolid" className="w-full" onPress={handleConfirmClearAll}>
<Text>{t("Clear all")}</Text>
</Button>
<Button variant="secondary" className="w-full" onPress={() => setShowClearAllConfirm(false)}>
<Text>{t("Cancel")}</Text>
</Button>
							</View>
						</Glass>
					</View>
				</Modal>
			)}
		</View>
	);
}
