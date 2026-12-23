import { useEffect } from "react";
import { Pressable } from "react-native";
import Animated from "react-native-reanimated";
import { CloudOffIcon, SyncedIcon } from "@/components/brand/icons";
import { type ToastIcon, useToast } from "@/components/ui/toast";
import { useScreenFocusedRef } from "@/hooks/use-screen-focused-ref";
import { selectOffline, useConnectivity } from "@/lib/connectivity";
import { format, t } from "@/lib/i18n";
import { APPEAR } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { getCachedSavedAt } from "@/lib/session-cache";
import { useColorScheme } from "@/lib/useColorScheme";

// The toast passes `size` and `color` to its icon; this one takes the variant's themed accent.
const OfflineToastIcon = (({ size, color }: { size?: number; color: string }) => <CloudOffIcon size={size} color={color} />) as unknown as ToastIcon;
const SyncedToastIcon = (({ size, color }: { size?: number; color: string }) => <SyncedIcon size={size} color={color} />) as unknown as ToastIcon;

// Every screen mounts its own indicator (week, month, settings…), so the
// announcement is tracked here: one "offline" toast per offline spell, one
// "back online" toast when it ends, whichever screen is showing.
let announcedOffline = false;

/**
 * Offline is quiet, not an error: a small cloud-off glyph while the device is
 * offline or showing saved data. Going offline raises a toast saying so (once,
 * not again on another screen); tap the glyph for what and since when; on
 * reconnect it clears with a "Back online" toast saying what was refreshed.
 * Renders nothing while online.
 */
export function OfflineIndicator({
	dayKey,
	glyph = true,
}: {
	dayKey: string;
	/** Hide the glyph but keep the toasts, when the screen already says it. */
	glyph?: boolean;
}) {
	const offline = useConnectivity(selectOffline);
	// Toasts follow the device only: failed retries and stale data never toast.
	const deviceOffline = useConnectivity((s) => !s.online);
	const { toast } = useToast();
	// Tab screens stay mounted, so only the visible one may toast (not one per tab).
	const focused = useScreenFocusedRef();

	const dark = useColorScheme().isDarkColorScheme;
	const say = () => {
		const savedAt = getCachedSavedAt(dayKey);
		toast({
			title: t("Offline"),
			description: savedAt ? t("Schedule saved at {time}", { time: format(new Date(savedAt), "HH:mm") }) : t("Showing saved days"),
			icon: OfflineToastIcon,
			// `info` toasts drop the second line.
			variant: "warning",
		});
	};

	useEffect(() => {
		if (deviceOffline) {
			if (announcedOffline || !focused.current) return;
			announcedOffline = true;
			say();
		} else if (announcedOffline) {
			// Every mounted indicator runs this in one pass: clear after it, so the spell ends even with none in focus.
			setTimeout(() => {
				announcedOffline = false;
			});
			if (!focused.current) return;
			toast({
				title: t("Back online"),
				description: t("Refreshing your calendar."),
				icon: SyncedToastIcon,
				variant: "success",
			});
		}
	}, [deviceOffline, toast, focused]);

	if (!offline || !glyph) return null;

	return (
		// A plain button inside the top bar's capsule, before search (mockups/ui.js `top`). Fades in, but no exiting or layout animation:
		// it runs inside headers that unmount with the whole tab group on logout, and Fabric asserts on that.
		<Animated.View entering={APPEAR}>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={t("Offline")}
				onPress={say}
				className="active:opacity-70"
				style={{ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" }}
			>
				<CloudOffIcon size={24} color={token(dark, "foreground")} />
			</Pressable>
		</Animated.View>
	);
}
