import type { IntegrationProvider, IntegrationStatus } from "@/shared";
import { isAxiosError } from "axios";
import { useRef, useState } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import { me } from "@/api/auth";
import { connectIntegration, updateIntegration } from "@/api/integrations";
import { T } from "@/components/home/t";
import { UiIcon } from "@/components/Icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { useUserStore } from "@/hooks/use-user-store";
import { t } from "@/lib/i18n";
import { loginFailure } from "@/lib/login-error";
import { APPEAR } from "@/lib/motion";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";
import { OverlaySheet, type OverlaySheetHandle } from "./overlay-sheet";

/** One password field for the LMS or Online, with a student ID field until the first account is connected. `update` replaces the stored password. */
export function LmsSheet({
	provider = "LMS",
	update = false,
	studentId,
	onClose,
	onConnected,
}: {
	provider?: IntegrationProvider;
	update?: boolean;
	studentId: string;
	onClose: () => void;
	onConnected: (status: IntegrationStatus) => void;
}) {
	const dark = useColorScheme().isDarkColorScheme;
	const sheet = useRef<OverlaySheetHandle>(null);
	// Fixed at opening: connecting fills `studentId` while the sheet slides out.
	const [asksId] = useState(!studentId);
	const [id, setId] = useState(studentId);
	const [password, setPassword] = useState("");
	const [busy, setBusy] = useState(false);
	const [wrong, setWrong] = useState(false);
	const [down, setDown] = useState(false);

	const typed = (set: (text: string) => void) => (text: string) => {
		set(text);
		setWrong(false);
		setDown(false);
	};

	const add = async () => {
		if (!password || !id.trim() || busy) return;
		setBusy(true);
		setWrong(false);
		setDown(false);
		try {
			onConnected(update ? await updateIntegration(provider, { password }) : await connectIntegration({ provider, username: id.trim(), password }));
			// The server now knows the student: the profile card and later sheets pick it up.
			void me()
				.then((u) => u && useUserStore.getState().updateUser(u))
				.catch(() => {});
			// Still busy, so the keyboard cannot send it again while the sheet slides out.
			sheet.current?.dismiss();
		} catch (error) {
			const kind = isAxiosError(error) ? loginFailure(error) : "upstream";
			setWrong(kind === "wrong");
			setDown(kind !== "wrong");
			setBusy(false);
		}
	};

	return (
		<OverlaySheet ref={sheet} onClose={onClose}>
			<T v="t2">{t(update ? "Change password" : provider === "LMS" ? "Connect LMS" : "Connect Online")}</T>
			<T v="meta" className="mt-1">
				{t(update ? "Enter it again to get your schedule" : provider === "LMS" ? "See assignments and due dates" : "Connect to see classes and exams")}
			</T>
			{asksId ? (
				<View className="mt-5">
					<Input
						value={id}
						onChangeText={typed(setId)}
						autoFocus
						keyboardType="number-pad"
						autoComplete="username"
						placeholder={t("Student ID")}
						returnKeyType="next"
					/>
				</View>
			) : null}
			<View className={asksId ? "mt-3" : "mt-5"}>
				<Input
					value={password}
					onChangeText={typed(setPassword)}
					secureTextEntry
					autoComplete="password"
					autoFocus={!asksId}
					placeholder={t(provider === "LMS" ? "LMS password" : "Online password")}
					onSubmitEditing={add}
					returnKeyType="go"
					aria-invalid={wrong}
				/>
			</View>
			{wrong || down ? (
				<Animated.View entering={APPEAR} accessibilityRole="alert" className="mt-3 flex-row items-center gap-2">
					<UiIcon name={wrong ? "warn" : "offline"} size={24} color={token(dark, "destructive")} />
					<T className="flex-1 text-destructive">{t(!wrong ? "Couldn't connect. Try again." : asksId ? "Check your student ID and password." : "Wrong password, try again")}</T>
				</Animated.View>
			) : null}
			<Button className="mt-5 w-full" disabled={!password || !id.trim()} loading={busy} onPress={add}>
				<Text>{t(update ? "Save" : "Add")}</Text>
			</Button>
		</OverlaySheet>
	);
}
