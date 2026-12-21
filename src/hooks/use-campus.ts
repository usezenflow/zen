import { useEffect } from "react";
import { AppState } from "react-native";
import { localServer } from "@/lib/local-api";
import { inBackground, onForeground } from "@/server/campus";
import { defineBackgroundSync, registerBackgroundSync } from "@/zen/lib/dlu/background";
import { pushWidgetsNow } from "@/zen/lib/widgets";

// Module scope, as the OS requires: the task may start with no screen mounted.
defineBackgroundSync(async () => {
	await inBackground(await localServer());
	await pushWidgetsNow(); // keeps the widget timeline rolling without the app opened
});

/** The campus on app open and every return to the foreground; the background task every 15 minutes or so. */
export function useCampus(): void {
	useEffect(() => {
		void registerBackgroundSync().catch(() => {});
		const run = () => void localServer().then((s) => onForeground(s)).catch(() => {});
		run();
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") run();
		});
		return () => sub.remove();
	}, []);
}
