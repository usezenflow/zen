import { type Href, Redirect, Stack, useRouter } from "expo-router";
import { View } from "react-native";
import { EmptyMark } from "@/components/brand/state-marks";
import { StateBlock } from "@/components/ui/state-block";
import { useLanguage } from "@/hooks/use-language";
import { useUserStore } from "@/hooks/use-user-store";
import { t } from "@/lib/i18n";

export default function NotFoundScreen() {
	useLanguage();
	const router = useRouter();
	const user = useUserStore((s) => s.user);
	const loading = useUserStore((s) => s.loading);

	// No redirect without a user: there is no login route, so it would land here again, forever.
	if (loading) return null;
	// Signed in: any unknown path (the bare launch URL) is just settings.
	if (user) return <Redirect href={"/(app)/settings" as Href} />;

	return (
		<>
			<Stack.Screen options={{ title: "" }} />
			<View className="flex-1 justify-center bg-background px-4">
				<StateBlock
					testID="not-found"
					mark={<EmptyMark size={64} />}
					title={t("We can't find that screen.")}
					action={{ label: t("Go home"), onPress: () => router.replace("/") }}
				/>
			</View>
		</>
	);
}
