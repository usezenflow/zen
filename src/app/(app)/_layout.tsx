import { Tabs } from "expo-router";
import { UpdatePrompt } from "@/components/update-prompt";
import { useLanguage } from "@/hooks/use-language";

export default function AppLayout() {
	useLanguage();
	return (
		<>
			<Tabs
				backBehavior="history"
				screenOptions={{ headerShown: false, animation: "none", sceneStyle: { backgroundColor: "transparent" } }}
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
