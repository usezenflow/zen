import { useEffect } from "react";
import { AppState } from "react-native";
import { localServer } from "@/lib/local-api";
import { inBackground, onForeground } from "@/server/campus";
import { flushTelemetry } from "@/server/telemetry";
import * as kv from "@/zen/lib/store";
import { defineBackgroundSync, registerBackgroundSync } from "@/zen/lib/dlu/background";
import { pushWidgetsNow } from "@/zen/lib/widgets";

const STATS_URL = process.env.EXPO_PUBLIC_STATS_URL ?? "https://zen-sink.alphazero25811.workers.dev";
const stats = (s: Awaited<ReturnType<typeof localServer>>) => flushTelemetry(s, { get: kv.kvGet, set: kv.kvSet }, STATS_URL).catch(() => 0);

// Module scope, as the OS requires: the task may start with no screen mounted.
defineBackgroundSync(async () => {
	const s = await localServer();
	await inBackground(s);
	await pushWidgetsNow(); // keeps the widget timeline rolling without the app opened
	await stats(s); // every 6 hours at most
});

/** The campus on app open and every return to the foreground; the background task every 15 minutes or so. */
export function useCampus(): void {
	useEffect(() => {
		void registerBackgroundSync().catch(() => {});
		const run = () =>
			void localServer()
				.then(async (s) => {
					await onForeground(s);
					await stats(s);
				})
				.catch(() => {});
		run();
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") run();
		});
		return () => sub.remove();
	}, []);
}
