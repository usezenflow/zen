import { zonedDate } from "@/core";
import { Pressable, View } from "react-native";
import { T } from "@/components/home/t";
import { Button } from "@/components/ui/button";
import { Glass } from "@/components/ui/glass";
import { Times } from "@/components/ui/panel";
import { Text } from "@/components/ui/text";
import { TypeBadge } from "@/components/ui/type-badge";
import { kindOf } from "@/lib/home/kind";
import type { NowState } from "@/lib/home/now";
import { hhmm } from "@/lib/home/now";
import { t } from "@/lib/i18n";

/** The task or study session running now, with its two actions (mockups/ui.js `nowCard`). Other states show nothing. */
export function NowCard({ state, tz, onOpen, onDone, onLater }: { state: NowState; tz: string; onOpen: () => void; onDone: () => void; onLater?: () => void }) {
	if (state.kind !== "run") return null;
	const kind = kindOf(state.session);
	if (kind !== "task" && kind !== "study") return null;
	const line = t("{n} min left", { n: state.minsLeft });
	const title = state.session.title;
	return (
		<View testID="now-card">
			<Glass radius={28} style={{ paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16, gap: 8 }}>
				<Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${line}`} onPress={onOpen} style={{ gap: 8 }}>
					<View className="flex-row items-center gap-2">
						<TypeBadge kind={kind} size="mini" />
						<Times line start={hhmm(zonedDate(state.session.scheduledStartTime as string, tz))} end={hhmm(state.end)} />
						<View className="h-1.5 flex-1 overflow-hidden rounded-[3px] bg-line" style={{ minWidth: 24 }}>
							<View className="h-full rounded-[3px] bg-bar" style={{ width: `${Math.round(state.progress * 100)}%` }} />
						</View>
						<T v="meta" numberOfLines={1} className="text-live">
							{line}
						</T>
					</View>
					<T v="t2" numberOfLines={2}>
						{title}
					</T>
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
