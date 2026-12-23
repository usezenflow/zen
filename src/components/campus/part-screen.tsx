import { type Href, useFocusEffect, useRouter } from "expo-router";
import { type ReactNode, useCallback, useState } from "react";
import { ScrollView, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { listIntegrations } from "@/api/integrations";
import { KoiMark } from "@/components/brand/koi";
import { SpinKoi } from "@/components/brand/spin-koi";
import { T } from "@/components/home/t";
import { RefreshCw } from "@/components/Icons";
import { OfflineIndicator } from "@/components/offline-indicator";
import { shortAgo } from "@/components/settings/dlu-account-status";
import { GlassButton } from "@/components/ui/glass-button";
import { StateBlock } from "@/components/ui/state-block";
import { BackHeader } from "@/components/ui/top-bar";
import { useLanguage } from "@/hooks/use-language";
import { usePart } from "@/hooks/use-part";
import { format, t } from "@/lib/i18n";
import { APPEAR } from "@/lib/motion";
import { ask, type Part, type PartState } from "@/zen/lib/sync";

function statusLine(queue: PartState, at: number | null): string | null {
	if (queue.st === "run") return t("Syncing…");
	if (queue.st === "wait") return t("Waiting to sync");
	if (queue.st === "retry" && queue.at) return t("Trying again at {time}", { time: format(new Date(queue.at), "HH:mm") });
	return at ? t("Synced {time}", { time: shortAgo(new Date(at).toISOString()) }) : null;
}

/** A screen of what the portal last gave (marks, fees): back, refresh, when it came, then the content or why there is none. */
export function PartScreen({
	part,
	title,
	loaded,
	empty,
	load,
	children,
}: {
	part: Part;
	title: string;
	/** False until the saved copy was read. */
	loaded: boolean;
	/** Shown in place of `children` when nothing was fetched yet. */
	empty: { title: string; synced: string; connect: string } | null;
	/** Reads the saved copy: on focus and each time a fetch lands. */
	load: () => void;
	children: ReactNode;
}) {
	useLanguage();
	const insets = useSafeAreaInsets();
	const router = useRouter();
	const { queue, at } = usePart(part, load);
	// A refused login counts as not connected: Settings is where the password is entered again.
	const [portal, setPortal] = useState(true);
	useFocusEffect(
		useCallback(() => {
			load();
			listIntegrations()
				.then((list) => setPortal(list.some((i) => i.provider === "PORTAL" && i.connected && !i.failing)))
				.catch(() => {});
		}, [load]),
	);
	const busy = queue.st === "run" || queue.st === "wait";
	const line = statusLine(queue, at);
	const refresh = () => void ask(part);

	return (
		<View className="flex-1">
			<View className="px-4 pb-3" style={{ paddingTop: insets.top + 4 }}>
				<BackHeader
					title={title}
					backLabel={t("Back")}
					onBack={() => (router.canGoBack() ? router.back() : router.replace("/(app)" as Href))}
					// Empty: the card below holds the one next step.
					end={empty ? undefined : <GlassButton accessibilityLabel={t("Sync now")} icon={RefreshCw} disabled={busy} onPress={refresh} />}
				/>
				<OfflineIndicator dayKey={part} glyph={false} />
				{line ? (
					<Animated.View entering={APPEAR}>
						<T v="meta" className="text-center" accessibilityLiveRegion="polite">
							{line}
						</T>
					</Animated.View>
				) : null}
			</View>
			{!loaded || (empty && busy) ? (
				<View className="flex-1 items-center justify-center">
					<SpinKoi size={72} />
				</View>
			) : (
				<Animated.View entering={APPEAR} style={{ flex: 1 }}>
					<ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 24 }}>
						{empty ? (
							<StateBlock
								testID={`${part}.state`}
								mark={<KoiMark size={64} />}
								title={empty.title}
								text={portal ? empty.synced : empty.connect}
								action={portal ? { label: t("Sync now"), onPress: refresh } : { label: t("Connect Online"), onPress: () => router.push("/settings?focus=dlu" as Href) }}
							/>
						) : (
							children
						)}
					</ScrollView>
				</Animated.View>
			)}
		</View>
	);
}

/** The one number the screen is about, on a glass card. */
export function Figure({ label, value, sub }: { label: string; value: string; sub?: string }) {
	return (
		<>
			<T v="meta">{label}</T>
			{/* Shrinks when it must: an amount cut or wrapped reads as another amount. */}
			<T v="figure" numberOfLines={1} adjustsFontSizeToFit style={{ fontVariant: ["tabular-nums"] }}>
				{value}
			</T>
			{sub ? <T v="meta">{sub}</T> : null}
		</>
	);
}

/** "HK01" as the portal says it, "HK1" or "Term 1" as shown. */
export const termName = (termId: string) => t("Term {term}", { term: termId.replace(/^HK0?/, "") });
