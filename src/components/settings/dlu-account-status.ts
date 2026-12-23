import type { IntegrationProvider, IntegrationStatus } from "@/shared";
import { isAxiosError } from "axios";
import { listIntegrations } from "@/api/integrations";
import { t } from "@/lib/i18n";

export const PROVIDER_LABEL: Record<IntegrationProvider, string> = {
	LMS: "LMS",
	get PORTAL() {
		return t("Student portal");
	},
};

/** Compact "5m ago" / "3h ago" / "2d ago". */
export function shortAgo(iso: string): string {
	const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
	if (minutes < 1) return t("just now");
	if (minutes < 60) return t("{count} min ago", { count: minutes });
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return t("{count} hours ago", { count: hours });
	return t("{count} days ago", { count: Math.floor(hours / 24) });
}

/** What the account feeds, or what it is doing now. The switch already says whether it is linked. */
export function rowSub(provider: IntegrationProvider, status: IntegrationStatus | undefined, syncing: boolean): string {
	if (status?.connected && (syncing || status.lastSyncStatus === "PROCESSING")) return t("Syncing");
	return provider === "LMS" ? t("Assignments and deadlines") : t("Classes and exams");
}

const SETTLE_POLL_MS = 3000;
const SETTLE_MAX_POLLS = 40;

/**
 * Re-read `provider`'s status until its run is no longer in progress. "done"
 * also means stopped by `isActive`; the caller checks it before reporting.
 */
export async function settleStatus(
	provider: IntegrationProvider,
	update: (provider: IntegrationProvider, status: IntegrationStatus) => void,
	isActive: () => boolean = () => true,
): Promise<"done" | "failed" | "timeout"> {
	for (let i = 0; i < SETTLE_MAX_POLLS; i++) {
		if (!isActive()) return "done";
		try {
			const fresh = (await listIntegrations()).find((s) => s.provider === provider);
			if (fresh) {
				update(provider, fresh);
				if (fresh.lastSyncStatus !== "PROCESSING") return fresh.lastSyncStatus === "FAILED" ? "failed" : "done";
			}
		} catch {
			return "failed";
		}
		await new Promise((resolve) => setTimeout(resolve, SETTLE_POLL_MS));
	}
	return "timeout";
}

/** Why a manual sync did not go through, in words a student can act on. */
export function syncErrorToast(
	error: unknown,
	provider: IntegrationProvider,
): {
	title: string;
	description: string;
} {
	if (isAxiosError(error)) {
		const status = error.response?.status;
		if (status === 429) {
			const seconds = Number(error.response?.headers?.["retry-after"]);
			return {
				title: t("Synced a moment ago"),
				description:
					Number.isFinite(seconds) && seconds > 0
						? t("Try again in {count} min.", {
								count: Math.ceil(seconds / 60),
							})
						: t("Try again shortly."),
			};
		}
		if (status === 409)
			return {
				title: t("Sync in progress"),
				description: t("It will finish soon."),
			};
		if (status === 502)
			return {
				title: t("Sync didn't finish"),
				description: t("Check your account details and try again."),
			};
		if (status === 503)
			return {
				title: t("Couldn't reach {provider}", {
					provider: PROVIDER_LABEL[provider],
				}),
				description: t("Try again in a bit."),
			};
	}
	return { title: t("Sync failed"), description: t("Try again in a moment.") };
}
