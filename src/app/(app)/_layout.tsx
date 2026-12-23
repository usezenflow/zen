import { Tabs } from "expo-router";
import { UpdatePrompt } from "@/components/update-prompt";
import { useLanguage } from "@/hooks/use-language";
import { DURATION } from "@/lib/motion";

export default function AppLayout() {
	useLanguage();
	return (
		<>
			<Tabs
				backBehavior="history"
				// Short: the old screen stays up until the fade ends.
				screenOptions={{ headerShown: false, animation: "fade", transitionSpec: { animation: "timing", config: { duration: DURATION.fast } }, sceneStyle: { backgroundColor: "transparent" } }}
				tabBar={() => null}
			>
				<Tabs.Screen name="index" />
				<Tabs.Screen name="settings" />
				<Tabs.Screen name="search" />
				<Tabs.Screen name="exams" />
				<Tabs.Screen name="marks" />
				<Tabs.Screen name="fees" />
			</Tabs>
			<UpdatePrompt />
		</>
	);
}
