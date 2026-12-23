import { zonedDate } from "@/core";
import type { IntegrationProvider } from "@/shared";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import { disconnectIntegration, syncIntegration } from "@/api/integrations";
import { LmsSheet } from "@/components/home/lms-sheet";
import { OverlaySheet, type OverlaySheetHandle } from "@/components/home/overlay-sheet";
import { T } from "@/components/home/t";
import { RefreshCw, Unlink } from "@/components/Icons";
import { PROVIDER_LABEL, rowSub, settleStatus, syncErrorToast } from "@/components/settings/dlu-account-status";
import { SwitchRow } from "@/components/settings/switch-row";
import { Banner } from "@/components/ui/banner";
import { DayHead, ListRow, Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { TypeBadge } from "@/components/ui/type-badge";
import { useIntegrationStore } from "@/hooks/use-integration-store";
import { useLanguage } from "@/hooks/use-language";
import { useUserStore } from "@/hooks/use-user-store";
import { t, weekdayShort } from "@/lib/i18n";
import { APPEAR, LEAVE, REFLOW } from "@/lib/motion";
import { deviceTimezone } from "@/lib/preferences";
import { studentIdOf } from "@/lib/student-id";

const PROVIDERS: IntegrationProvider[] = ["PORTAL", "LMS"];
const ICON = { PORTAL: "book", LMS: "page" } as const;
const KIND = { PORTAL: "lec", LMS: "asg" } as const;

/** Connections group: one switch per account, a banner when its sync keeps failing, the phone calendar row after them. */
export function DluAccountsSection({ extra }: { extra?: ReactNode }) {
	useLanguage();
	const { toast, confirm } = useToast();
	const tz = useUserStore((s) => s.user?.timezone) ?? deviceTimezone();
	const { integrations, updateIntegration, loading } = useIntegrationStore();
	// The server only accepts the student's own ID.
	const ownId = studentIdOf(useUserStore((s) => s.user?.email)) ?? "";
	const [password, setPassword] = useState<{ provider: IntegrationProvider; update: boolean } | null>(null);
	const [managing, setManaging] = useState<IntegrationProvider | null>(null);
	const manageSheet = useRef<OverlaySheetHandle>(null);
	/** The manage sheet hands over to the password sheet once it is out. */
	const toPassword = useRef(false);
	const [syncing, setSyncing] = useState<IntegrationProvider[]>([]);
	// Stops the status poll once the section unmounts.
	const mounted = useRef(true);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);

	const statusOf = (provider: IntegrationProvider) => integrations.find((i) => i.provider === provider);

	const sync = async (provider: IntegrationProvider) => {
		setSyncing((s) => [...s, provider]);
		try {
			const status = await syncIntegration(provider);
			updateIntegration(provider, status);
			const outcome = status.syncPending ? await settleStatus(provider, updateIntegration, () => mounted.current) : "done";
			if (!mounted.current) return;
			if (outcome === "done") toast(t("{provider} synced", { provider: PROVIDER_LABEL[provider] }), "success", { icon: RefreshCw });
			else if (outcome === "timeout") toast({ title: t("Sync in progress"), description: t("It will finish soon."), variant: "warning", icon: RefreshCw });
			else toast({ title: t("Sync failed"), description: t("Try again in a moment."), variant: "destructive", icon: RefreshCw });
		} catch (err) {
			if (mounted.current) toast({ ...syncErrorToast(err, provider), variant: "destructive", icon: RefreshCw });
		} finally {
			setSyncing((s) => s.filter((p) => p !== provider));
		}
	};

	const disconnect = async (provider: IntegrationProvider) => {
		const before = useIntegrationStore.getState().integrations.find((i) => i.provider === provider);
		updateIntegration(provider, { connected: false, failing: false });
		try {
			updateIntegration(provider, await disconnectIntegration(provider));
			toast(t("Disconnected"), "success", { icon: Unlink });
		} catch {
			if (before) updateIntegration(provider, before);
			toast(t("Couldn't disconnect"), "destructive", { icon: Unlink });
		}
	};

	const askDisconnect = (provider: IntegrationProvider) => {
		// The server drops the synced schedule with the last account.
		const last = !integrations.some((i) => i.provider !== provider && i.connected);
		confirm(t("Disconnect {provider}?", { provider: PROVIDER_LABEL[provider] }), {
			description: t(last ? "Your classes, exams and assignments from school will be removed." : "You'll need your password to connect again."),
			confirmLabel: t("Disconnect"),
			variant: "destructive",
			onConfirm: () => void disconnect(provider),
		});
	};

	const failing = PROVIDERS.filter((p) => statusOf(p)?.failing);
	// A failing account keeps its row under the banner, so it can still be disconnected.
	const rows = PROVIDERS;

	return (
		<>
			<DayHead name={t("Connections")} />
			{failing.map((provider) => {
				const since = statusOf(provider)?.lastSuccessAt;
				return (
					<Animated.View key={provider} entering={APPEAR} exiting={LEAVE} layout={REFLOW} className="mb-3">
						<Banner
							icon="warn"
							kind="danger"
							title={t("{provider} needs a new password", { provider: PROVIDER_LABEL[provider] })}
							body={since ? t("Updates stopped on {day}", { day: weekdayShort(zonedDate(since, tz)) }) : undefined}
							action={t("Enter again")}
							onAction={() => setPassword({ provider, update: true })}
						/>
					</Animated.View>
				);
			})}
			{rows.length || extra ? (
				<Animated.View layout={REFLOW}>
				<Panel testID="settings.connections">
					{[
						...rows.map((provider) => {
							const label = PROVIDER_LABEL[provider];
							const lead = <TypeBadge kind={KIND[provider]} size="mid" icon={ICON[provider]} />;
							// The name is known before the status is, so only the second line waits.
							if (loading) return <ListRow key={provider} lead={lead} title={label} sub={<Skeleton className="h-[19px] w-1/2" />} />;
							const status = statusOf(provider);
							const connected = !!status?.connected;
							return (
								<SwitchRow
									key={provider}
									testID={`dlu.row.${provider}`}
									lead={lead}
									title={label}
									sub={rowSub(provider, status, syncing.includes(provider))}
									onPress={() => (connected ? setManaging(provider) : setPassword({ provider, update: false }))}
									checked={connected}
									onCheckedChange={(on) => (on ? setPassword({ provider, update: false }) : askDisconnect(provider))}
								/>
							);
						}),
						extra,
					]}
				</Panel>
				</Animated.View>
			) : null}

			{password ? (
				<LmsSheet
					provider={password.provider}
					update={password.update}
					studentId={ownId}
					onClose={() => setPassword(null)}
					onConnected={(status) => {
						updateIntegration(password.provider, status);
						toast(t(password.update ? "Password updated" : "Connected"), "success");
					}}
				/>
			) : null}

			{managing ? (
				<OverlaySheet
					ref={manageSheet}
					onClose={() => {
						setManaging(null);
						if (toPassword.current) setPassword({ provider: managing, update: true });
						toPassword.current = false;
					}}
				>
					<T v="t2" className="p-1">
						{PROVIDER_LABEL[managing]}
					</T>
					<View className="mt-3">
						<Panel>
							<ListRow
								lead={<TypeBadge kind="plain" size="mid" icon="retry" />}
								title={t("Sync now")}
								onPress={() => {
									void sync(managing);
									manageSheet.current?.dismiss();
								}}
							/>
							<ListRow
								lead={<TypeBadge kind="plain" size="mid" icon="key" />}
								title={t("Change password")}
								onPress={() => {
									toPassword.current = true;
									manageSheet.current?.dismiss();
								}}
							/>
							<ListRow
								lead={<TypeBadge kind="plain" size="mid" icon={<Unlink />} />}
								title={t("Disconnect")}
								onPress={() => {
									askDisconnect(managing);
									manageSheet.current?.dismiss();
								}}
							/>
						</Panel>
					</View>
				</OverlaySheet>
			) : null}
		</>
	);
}
