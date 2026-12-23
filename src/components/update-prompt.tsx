import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { AppState, ScrollView, View } from "react-native";
import { KoiMark } from "@/components/brand/koi";
import { OverlaySheet, type OverlaySheetHandle } from "@/components/home/overlay-sheet";
import { T } from "@/components/home/t";
import { Check, UiIcon } from "@/components/Icons";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { TypeBadge } from "@/components/ui/type-badge";
import { checkUpdate, installUpdate } from "@/lib/app-update";
import type { AvailableUpdate } from "@/lib/app-update-version";
import { t } from "@/lib/i18n";
import { token } from "@/lib/palette/theme";
import { useColorScheme } from "@/lib/useColorScheme";

/** Each version is offered once per app run, so dismissing it does not nag. */
let offered: string | null = null;

type Listener = (update: AvailableUpdate) => void;
const listeners = new Set<Listener>();

/** A tap on the version row in Settings opens the sheet for an update it found. */
export function offerUpdate(update: AvailableUpdate) {
	for (const listen of listeners) listen(update);
}

type Phase = { kind: "new" } | { kind: "loading"; pct: number } | { kind: "failed" };

/**
 * mockups/update.html: a sheet with the release notes, a progress line while the download runs and a retry after a failure.
 * Mounted once in the signed-in shell; it checks on launch and on return to the foreground.
 */
export function UpdatePrompt() {
	const [update, setUpdate] = useState<AvailableUpdate | null>(null);
	const [phase, setPhase] = useState<Phase>({ kind: "new" });
	const dark = useColorScheme().isDarkColorScheme;
	const sheet = useRef<OverlaySheetHandle>(null);
	/** While the sheet slides out, an update found waits here for a sheet of its own. */
	const leaving = useRef(false);
	const next = useRef<AvailableUpdate | null>(null);
	const [run, setRun] = useState(0);

	useEffect(() => {
		const show = (found: AvailableUpdate) => {
			offered = found.version;
			if (leaving.current) next.current = found;
			else setUpdate(found);
		};
		listeners.add(show);
		const check = () =>
			void checkUpdate().then(
				(found) => {
					if (!found || offered === found.version) return;
					show(found);
				},
				() => {},
			);
		check();
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") check();
		});
		return () => {
			listeners.delete(show);
			sub.remove();
		};
	}, []);

	if (!update) return null;

	const dismiss = () => {
		leaving.current = true;
		sheet.current?.dismiss();
	};
	const closed = () => {
		setUpdate(next.current);
		setRun((n) => n + 1);
		next.current = null;
		leaving.current = false;
		setPhase({ kind: "new" });
	};
	const install = async () => {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
		setPhase({ kind: "loading", pct: 0 });
		try {
			await installUpdate(update, (pct) => setPhase({ kind: "loading", pct }));
			// Dragged away during the download: there is no sheet to close.
			if (sheet.current) dismiss();
			else setPhase({ kind: "new" });
		} catch {
			setPhase({ kind: "failed" });
		}
	};

	const loading = phase.kind === "loading";
	const failed = phase.kind === "failed";
	return (
		<OverlaySheet key={run} ref={sheet} onClose={closed}>
			<View className="flex-row items-center gap-4">
				<KoiMark size={52} />
				<View className="flex-1">
					<T v="t2">{t(failed ? "Download failed" : "Update available")}</T>
					<T v="meta">{update.version}</T>
				</View>
			</View>
			{phase.kind === "new" && update.notes.length ? (
				<ScrollView className="mt-4 max-h-60" showsVerticalScrollIndicator={false}>
					<View className="gap-3">
						{update.notes.map((note) => (
							<View key={note} className="flex-row items-start gap-3">
								<TypeBadge kind="study" size="mini" icon={<Check size={14} strokeWidth={2} />} />
								<T v="body" className="flex-1">
									{note}
								</T>
							</View>
						))}
					</View>
				</ScrollView>
			) : null}
			{loading ? (
				<View className="mt-6">
					<View
						accessible
						accessibilityRole="progressbar"
						accessibilityLabel={t("Update")}
						accessibilityValue={{ min: 0, max: 100, now: phase.pct }}
						className="h-2.5 overflow-hidden rounded-full bg-line"
					>
						<View className="h-full rounded-full bg-bar" style={{ width: `${phase.pct}%` }} />
					</View>
					<T v="meta" className="mt-2">
						{t("Downloading {pct}%", { pct: phase.pct })}
					</T>
				</View>
			) : null}
			{failed ? (
				<T v="body" className="mt-4">
					{t("Check the network and try again.")}
				</T>
			) : null}
			<View className="mt-6 gap-3">
				{loading ? null : (
					<Button className="w-full" onPress={() => void install()}>
						<UiIcon name={failed ? "retry" : "down2"} size={24} color={token(dark, "primaryForeground")} />
						<Text>{t(failed ? "Retry" : "Update")}</Text>
					</Button>
				)}
				<Button variant="secondary" className="w-full" onPress={dismiss}>
					<Text>{t("Not now")}</Text>
				</Button>
			</View>
		</OverlaySheet>
	);
}
