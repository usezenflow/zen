import { View } from "react-native";
import { Glass } from "@/components/ui/glass";

const SECTIONS = [3, 2, 2];

/** Grouped cards of settings rows, at the sizes of `DayHead`, `Panel` and `ListRow` so nothing jumps when they land. Still: it shows for a frame or two, and a sweep per bar would slow that frame. */
export function SettingsSkeleton() {
	return (
		<View testID="settings.skeleton">
			{SECTIONS.map((rows, s) => (
				<View key={s}>
					<View className="px-1 pb-2 pt-6">
						<View className="h-[22px] w-24 rounded-[14px] bg-line" />
					</View>
					<Glass radius={28} className="overflow-hidden">
						{Array.from({ length: rows }, (_, i) => (
							<View key={i} className="flex-row items-center gap-3 px-3.5 py-3.5">
								<View className="size-11 rounded-full bg-line" />
								<View className="flex-1 gap-0.5">
									<View className={i % 2 ? "h-6 w-1/3 rounded-[14px] bg-line" : "h-6 w-1/2 rounded-[14px] bg-line"} />
									<View className="h-5 w-2/3 rounded-[14px] bg-line" />
								</View>
							</View>
						))}
					</Glass>
				</View>
			))}
		</View>
	);
}
