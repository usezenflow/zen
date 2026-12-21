import { useEffect } from "react";
import { AppState } from "react-native";
import { notifySessionsMutated } from "@/lib/session-cache";
import { listenWidgets, pushWidgets } from "@/zen/lib/widgets";

/** Keeps the home and lock screen widgets current (on mount, on foreground; writes push from the local API) and lands ticks made on them. */
export function useIosWidgetSync() {
	useEffect(() => {
		pushWidgets();
		const stop = listenWidgets(notifySessionsMutated);
		const appState = AppState.addEventListener("change", (state) => {
			if (state === "active") pushWidgets();
		});
		return () => {
			stop();
			appState.remove();
		};
	}, []);
}
