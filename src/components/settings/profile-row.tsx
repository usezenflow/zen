import { DEFAULT_USER_NAME, type User } from "@/shared";
import { View } from "react-native";
import { KoiMark } from "@/components/brand/koi";
import { T } from "@/components/home/t";
import { useLanguage } from "@/hooks/use-language";
import { t } from "@/lib/i18n";
import { token } from "@/lib/palette/theme";
import { studentIdOf } from "@/lib/student-id";

/** The ink card: dark tokens in both modes, the mockups' `.vivid`. */
const INK = "#262421";

/** Profile card (mockups/views.js `settings`): the real name over the student number, or the number over the school, or a nudge to connect Online. */
export function ProfileRow({ user }: { user: User }) {
	useLanguage();
	const studentNumber = studentIdOf(user.email);
	const name = user.name && user.name !== DEFAULT_USER_NAME ? user.name : null;
	// Until Online is connected there is neither a name nor a number to show.
	const [title, sub] = name
		? [name, studentNumber ?? t("Da Lat University")]
		: studentNumber
			? [studentNumber, t("Da Lat University")]
			: [t("Your profile"), t("Connect Online to show your name")];
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 16,
				padding: 20,
				borderRadius: 28,
				borderWidth: 1,
				borderColor: token(true, "glassEdge"),
				backgroundColor: INK,
			}}
		>
			<View className="size-14 items-center justify-center rounded-full" style={{ backgroundColor: token(true, "kindDnd") }}>
				<KoiMark size={34} color={token(true, "kindDndInk")} eye={INK} />
			</View>
			<View className="min-w-0 flex-1">
				<T v="t2" numberOfLines={1} style={{ color: token(true, "foreground") }}>
					{title}
				</T>
				<T v="meta" style={{ color: token(true, "mutedForeground") }}>
					{sub}
				</T>
			</View>
		</View>
	);
}
