import { zonedDate } from "@/core";
import type { IntegrationProvider } from "@/shared";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { disconnectIntegration, syncIntegration } from "@/api/integrations";
import { LmsSheet } from "@/components/home/lms-sheet";
import { OverlaySheet } from "@/components/home/overlay-sheet";
import { T } from "@/components/home/t";
import { RefreshCw, Unlink } from "@/components/Icons";
import { PROVIDER_LABEL, rowSub, settleStatus, syncErrorToast } from "@/components/settings/dlu-account-status";
import { Banner } from "@/components/ui/banner";
import { DayHead, ListRow, Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { TypeBadge } from "@/components/ui/type-badge";
import { useIntegrationStore } from "@/hooks/use-integration-store";
import { useLanguage } from "@/hooks/use-language";
import { useUserStore } from "@/hooks/use-user-store";
import { t, weekdayShort } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
import { studentIdOf } from "@/lib/student-id";

const PROVIDERS: IntegrationProvider[] = ["PORTAL", "LMS"];
const ICON = { PORTAL: "book", LMS: "page" } as const;
const KIND = { PORTAL: "lec", LMS: "asg" } as const;

/** Connections group: one switch per account, a banner when its sync keeps failing, the phone calendar row after them. */
export function DluAccountsSection({ extra }: { extra?: ReactNode }) {
	useLanguage();
	const { toast } = useToast();
	const tz = usePreferences().prefs.timezone;
	const { integrations, updateIntegration, loading } = useIntegrationStore();
	// The server only accepts the student's own ID.
	const ownId = studentIdOf(useUserStore((s) => s.user?.email)) ?? "";
	const [password, setPassword] = useState<{ provider: IntegrationProvider; update: boolean } | null>(null);
	const [managing, setManaging] = useState<IntegrationProvider | null>(null);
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
			else toast({ title: t("Sync failed"), description: t("Try again in a moment."), variant: "destructive", icon: RefreshCw });
		} catch (err) {
			if (mounted.current) toast({ ...syncErrorToast(err, provider), variant: "destructive", icon: RefreshCw });
		} finally {
			setSyncing((s) => s.filter((p) => p !== provider));
		}
	};

	const disconnect = async (provider: IntegrationProvider) => {
		try {
			updateIntegration(provider, await disconnectIntegration(provider));
			toast(t("Disconnected"), "success", { icon: Unlink });
		} catch {
			toast(t("Couldn't disconnect"), "destructive", { icon: Unlink });
		}
	};

	const failing = PROVIDERS.filter((p) => statusOf(p)?.failing);
	const rows = PROVIDERS.filter((p) => !failing.includes(p));

	return (
		<>
			<DayHead name={t("Connections")} />
			{failing.map((provider) => {
				const since = statusOf(provider)?.lastSuccessAt;
				return (
					<View key={provider} className="mb-3">
						<Banner
							icon="warn"
							kind="exam"
							title={t("{provider} needs a new password", { provider: PROVIDER_LABEL[provider] })}
							body={since ? t("Updates stopped on {day}", { day: weekdayShort(zonedDate(since, tz)) }) : undefined}
							action={t("Enter again")}
							onAction={() => setPassword({ provider, update: true })}
						/>
					</View>
				);
			})}
			<Panel testID="settings.connections">
				{[
					...rows.map((provider) => {
						if (loading) {
							return (
								<View key={provider} className="h-[72px] flex-row items-center gap-3 px-3.5">
									<Skeleton className="size-11 rounded-full" />
									<View className="flex-1 gap-2">
										<Skeleton className="h-4 w-1/3" />
										<Skeleton className="h-3 w-1/2" />
									</View>
								</View>
							);
						}
						const status = statusOf(provider);
						const connected = !!status?.connected;
						const label = PROVIDER_LABEL[provider];
						return (
							<ListRow
								key={provider}
								testID={`dlu.row.${provider}`}
								lead={<TypeBadge kind={KIND[provider]} size="mid" icon={ICON[provider]} />}
								title={label}
								sub={rowSub(provider, status, syncing.includes(provider))}
								onPress={connected ? () => setManaging(provider) : undefined}
								right={
									<Switch
										accessibilityLabel={label}
										checked={connected}
										onCheckedChange={(on) => (on ? setPassword({ provider, update: false }) : void disconnect(provider))}
									/>
								}
							/>
						);
					}),
					extra,
				]}
			</Panel>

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
				<OverlaySheet onClose={() => setManaging(null)}>
					<T v="t2">{PROVIDER_LABEL[managing]}</T>
					<View className="mt-4">
						<Panel>
							<ListRow
								lead={<TypeBadge kind="task" size="mid" icon="retry" />}
								title={t("Sync now")}
								onPress={() => {
									void sync(managing);
									setManaging(null);
								}}
							/>
							<ListRow
								lead={<TypeBadge kind="task" size="mid" icon="pencil" />}
								title={t("Change password")}
								onPress={() => {
									setPassword({ provider: managing, update: true });
									setManaging(null);
								}}
							/>
						</Panel>
					</View>
				</OverlaySheet>
			) : null}
		</>
	);
}
