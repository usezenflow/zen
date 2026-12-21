import { type Href, Redirect, Stack, useRouter } from "expo-router";
import { View } from "react-native";
import { EmptyMark } from "@/components/brand/state-marks";
import { StateBlock } from "@/components/ui/state-block";
import { useLanguage } from "@/hooks/use-language";
import { useUserStore } from "@/hooks/use-user-store";
import { t } from "@/lib/i18n";
import { routeForSession } from "@/lib/onboarding";

export default function NotFoundScreen() {
	useLanguage();
	const router = useRouter();
	const user = useUserStore((s) => s.user);
	const loading = useUserStore((s) => s.loading);

	// The route guards in `_layout.tsx` unmount the groups the session can't
	// use, so a launch URL of "/" (which matches `(app)/index`) is "not found"
	// for a signed-out user. Send them to their own group.
	if (loading) return null;
	const target = routeForSession(!!user, "");
	if (target) return <Redirect href={target as Href} />;
	// Signed in: any unknown path (the bare launch URL) is just settings.
	if (user) return <Redirect href={"/(app)/settings" as Href} />;

	return (
		<>
			<Stack.Screen options={{ title: t("Oops!") }} />
			<View className="flex-1 justify-center bg-background">
				<StateBlock
					testID="not-found"
					mark={<EmptyMark size={84} />}
					title={t("We can't find that screen.")}
					action={{ label: t("Go home"), onPress: () => router.replace("/") }}
				/>
			</View>
		</>
	);
}
