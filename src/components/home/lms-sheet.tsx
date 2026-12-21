import type { IntegrationProvider, IntegrationStatus } from "@/shared";
import { isAxiosError } from "axios";
import { useState } from "react";
import { View } from "react-native";
import { me } from "@/api/auth";
import { connectIntegration, updateIntegration } from "@/api/integrations";
import { T } from "@/components/home/t";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { useUserStore } from "@/hooks/use-user-store";
import { t } from "@/lib/i18n";
import { loginFailure } from "@/lib/login-error";
import { OverlaySheet } from "./overlay-sheet";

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
	const [id, setId] = useState(studentId);
	const [password, setPassword] = useState("");
	const [busy, setBusy] = useState(false);
	const [wrong, setWrong] = useState(false);
	const [down, setDown] = useState(false);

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
			onClose();
		} catch (error) {
			const kind = isAxiosError(error) ? loginFailure(error) : "upstream";
			setWrong(kind === "wrong");
			setDown(kind !== "wrong");
		} finally {
			setBusy(false);
		}
	};

	return (
		<OverlaySheet onClose={onClose}>
			<T v="t2">{t(provider === "LMS" ? "Add LMS password" : "Online password")}</T>
			<T v="meta" className="mt-1">
				{t(provider === "LMS" ? "See assignments and due dates" : "Enter it again to get your schedule")}
			</T>
			{studentId ? null : (
				<View className="mt-5">
					<Input
						value={id}
						onChangeText={setId}
						autoFocus
						keyboardType="number-pad"
						autoComplete="username"
						placeholder={t("Student ID")}
						returnKeyType="next"
					/>
				</View>
			)}
			<View className={studentId ? "mt-5" : "mt-3"}>
				<Input
					value={password}
					onChangeText={setPassword}
					secureTextEntry
					autoFocus={!!studentId}
					placeholder={t(provider === "LMS" ? "LMS password" : "Online password")}
					onSubmitEditing={add}
					returnKeyType="go"
					aria-invalid={wrong}
				/>
			</View>
			{wrong ? (
				<T v="body" className="mt-3 text-destructive">
					{t("Wrong password, try again")}
				</T>
			) : null}
			{down ? (
				<T v="body" className="mt-3">
					{t("Couldn't connect. Try again.")}
				</T>
			) : null}
			<Button className="mt-5 w-full" disabled={!password || !id.trim()} loading={busy} onPress={add}>
				<Text>{t("Add")}</Text>
			</Button>
		</OverlaySheet>
	);
}
