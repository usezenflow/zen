import { zonedDate } from "@/core";
import { Pressable, View } from "react-native";
import { T } from "@/components/home/t";
import { Button } from "@/components/ui/button";
import { Glass } from "@/components/ui/glass";
import { Text } from "@/components/ui/text";
import { TypeBadge } from "@/components/ui/type-badge";
import { kindOf } from "@/lib/home/kind";
import type { NowState } from "@/lib/home/now";
import { hhmm } from "@/lib/home/now";
import { t } from "@/lib/i18n";

/** The work running now: its title, time left and hours under it, progress, then its two actions. */
export function NowCard({ state, tz, onOpen, onDone, onLater }: { state: NowState; tz: string; onOpen: () => void; onDone: () => void; onLater?: () => void }) {
	if (state.kind !== "run") return null;
	const kind = kindOf(state.session);
	const line = t("{n} min left", { n: state.minsLeft });
	const title = state.session.title;
	return (
		<View testID="now-card">
			<Glass radius={28} style={{ padding: 16, gap: 16 }}>
				<Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${line}`} onPress={onOpen} className="active:opacity-70" style={{ gap: 12 }}>
					<View className="flex-row items-center gap-3">
						<TypeBadge kind={kind} size="mid" />
						<View className="min-w-0 flex-1" style={{ gap: 2 }}>
							<T v="t2">{title}</T>
							<View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 10 }}>
								<T v="meta" w="semibold" className="text-live">
									{line}
								</T>
								<T v="meta">{t("{from} to {to}", { from: hhmm(zonedDate(state.session.scheduledStartTime as string, tz)), to: hhmm(state.end) })}</T>
							</View>
						</View>
					</View>
					<View className="h-1.5 overflow-hidden rounded-[3px] bg-line">
						<View className="h-full rounded-[3px] bg-bar" style={{ width: `${Math.round(state.progress * 100)}%` }} />
					</View>
				</Pressable>
				<View className="flex-row gap-2">
					<View className="flex-1">
						<Button size="act" className="w-full" onPress={onDone} testID="now-done">
							<Text>{t("Done")}</Text>
						</Button>
					</View>
					{onLater ? (
						<View className="flex-1">
							<Button variant="secondary" size="act" className="w-full" onPress={onLater} testID="now-later">
								<Text>{t("Continue later")}</Text>
							</Button>
						</View>
					) : null}
				</View>
			</Glass>
		</View>
	);
}
