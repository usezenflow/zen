import type { NotificationDto } from "@/shared";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Modal, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { undoPlan } from "@/api/tasks";
import { SpinKoi } from "@/components/brand/spin-koi";
import { EmptyMark, ErrorMark } from "@/components/brand/state-marks";
import { T } from "@/components/home/t";
import { Trash2 } from "@/components/Icons";
import { NotificationRowItem } from "@/components/notifications/notification-row";
import { Button } from "@/components/ui/button";
import { Glass } from "@/components/ui/glass";
import { Panel } from "@/components/ui/panel";
import { StateBlock } from "@/components/ui/state-block";
import { Text } from "@/components/ui/text";
import { useToast } from "@/components/ui/toast";
import { BackHeader } from "@/components/ui/top-bar";
import { useAfterPaint } from "@/hooks/use-after-paint";
import { useDelayedLoading } from "@/hooks/use-delayed-loading";
import { useLanguage } from "@/hooks/use-language";
import { useNotificationsStore, viewSessionOnCalendar } from "@/hooks/use-notifications";
import { useOffline } from "@/hooks/use-offline";
import { useUserStore } from "@/hooks/use-user-store";
import { t } from "@/lib/i18n";
import { safeBack } from "@/lib/nav";
import { rescheduleWithToast } from "@/lib/reschedule-toast";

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

	const items = useNotificationsStore((state) => state.items);
	const loading = useNotificationsStore((state) => state.loading);
	const painted = useAfterPaint();
	const showSkeleton = useDelayedLoading(loading || !painted);
	const failed = useNotificationsStore((state) => state.failed);
	const refreshing = useNotificationsStore((state) => state.refreshing);
	const fetchNotifications = useNotificationsStore((state) => state.fetchNotifications);
	const dismiss = useNotificationsStore((state) => state.dismiss);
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

	const handleDismiss = useCallback(
		async (id: string) => {
			void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
			try {
				await dismiss(id);
			} catch {
				toast({
					title: t("Couldn't dismiss notification"),
					description: t("Try again in a moment."),
					variant: "destructive",
					icon: "bell",
				});
			}
		},
		[dismiss, toast],
	);

	const handleDeleteSelected = useCallback(async () => {
		if (selectedIds.size === 0) return;
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
		const count = selectedIds.size;
		const ids = Array.from(selectedIds);
		setSelectedIds(new Set());
		setIsSelecting(false);
		try {
			await dismissMany(ids);
			toast(t("Deleted {count} notifications", { count }), "default", {
				icon: "trash",
			});
		} catch {
			toast({
				title: t("Couldn't delete notifications"),
				description: t("Try again in a moment."),
				variant: "destructive",
				icon: "trash",
			});
		}
	}, [selectedIds, dismissMany, toast]);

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

	const handleSelectAll = useCallback(() => {
		void Haptics.selectionAsync();
		if (selectedIds.size === items.length) {
			setSelectedIds(new Set());
		} else {
			setSelectedIds(new Set(items.map((x) => x.id)));
		}
	}, [items, selectedIds.size]);

	return (
		<View className="flex-1" style={{ paddingTop: insets.top + 4 }}>
			<View className="px-4">
				{isSelecting ? (
					<BackHeader
						title={`${selectedIds.size} ${t("selected")}`}
						backLabel={t("Cancel selection")}
						onBack={exitSelecting}
						end={
							<Button variant="secondary" size="act" onPress={handleSelectAll}>
								<Text>{allSelected ? t("Deselect all") : t("All")}</Text>
							</Button>
						}
					/>
				) : (
					<BackHeader title={t("Notifications")} backLabel={t("Back")} onBack={() => safeBack(router)} />
				)}
			</View>

			{showSkeleton ? (
				<View className="flex-1 items-center justify-center">
					<SpinKoi size={72} />
				</View>
			) : (
				<ScrollView
					refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchNotifications("refresh")} />}
					contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 24 }}
				>
					{items.length ? (
						<Panel>
							{items.map((notification) => (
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
							))}
						</Panel>
					) : failed ? (
						<View className="mt-3">
							<StateBlock
								testID="notifications.state"
								mark={<ErrorMark size={64} />}
								title={t("Couldn't load")}
								action={{ label: t("Try again"), onPress: () => void fetchNotifications("refresh") }}
							/>
						</View>
					) : (
						<View className="mt-3">
							<StateBlock testID="notifications.state" mark={<EmptyMark size={64} />} title={t("No notifications yet")} />
						</View>
					)}
				</ScrollView>
			)}

			{isSelecting && (
				<View className="px-4 pt-2" style={{ paddingBottom: Math.max(insets.bottom - 8, 16) }}>
					<Button
						variant="destructive"
						className="w-full"
						disabled={selectedIds.size === 0}
						onPress={allSelected ? () => setShowClearAllConfirm(true) : handleDeleteSelected}
						accessibilityLabel={t("Delete selected")}
					>
						<Trash2 size={24} className="text-destructive" />
						<Text>{t("Delete {count}", { count: selectedIds.size })}</Text>
					</Button>
				</View>
			)}

			{showClearAllConfirm && (
				<Modal visible transparent animationType="fade">
					<View className="flex-1 items-center justify-center bg-background/80 px-5">
						<Glass radius={28} className="w-full max-w-[384px] gap-3 p-6">
							<T v="t3">{t("Clear all notifications?")}</T>
							<T v="meta">{t("Every notification will be removed for good. This can't be undone.")}</T>
							<View className="mt-3 flex-row gap-3">
								<Button variant="secondary" className="flex-1" onPress={() => setShowClearAllConfirm(false)}>
									<Text>{t("Cancel")}</Text>
								</Button>
								<Button variant="destructive" className="flex-1" onPress={handleConfirmClearAll}>
									<Text>{t("Clear all")}</Text>
								</Button>
							</View>
						</Glass>
					</View>
				</Modal>
			)}
		</View>
	);
}
