import { isAxiosError } from "axios";
import { debugLog } from "@/lib/debug-log";
import { t } from "@/lib/i18n";
import { extractServerMessage, OFFLINE_ERROR_CODE } from "@/lib/save-error";

/** Logs a failed call (`[zf] palette.<where>` in Metro) and returns a short reason for the toast. */
export function reportError(where: string, error: unknown): string {
	if (isAxiosError(error)) {
		const status = error.response?.status;
		const serverMessage = extractServerMessage(error.response?.data);
		debugLog(`palette.${where}`, {
			status,
			code: error.code,
			method: error.config?.method,
			url: error.config?.url,
			message: serverMessage ?? error.message,
		});
		return statusReason(status, serverMessage, error.code);
	}
	const message = error instanceof Error ? error.message : String(error);
	debugLog(`palette.${where}`, message);
	return t("Something went wrong. Try again.");
}

/** The toast reason for an HTTP status; 400/422 messages translate via i18n or pass through when untranslated. */
function statusReason(status: number | undefined, message: string | undefined, code?: string): string {
	if (code === OFFLINE_ERROR_CODE) return t("You're offline");
	if (!status) return t("Couldn't reach Zenflow");
	if (status === 400 || status === 422) {
		const trimmed = message?.trim();
		if (!trimmed) return t("Check the details and try again.");
		const whole = t(trimmed);
		if (whole !== trimmed) return whole;
		return trimmed
			.split("\n")
			.map((line) => t(line.trim()))
			.join("\n");
	}
	if (status === 401) return t("Sign in again");
	if (status === 403) return t("You can't do that");
	if (status === 404) return t("Couldn't find that item");
	if (status === 409) return t("Conflicts with another change. Refresh and try again.");
	if (status === 429) return t("Too many tries. Wait a bit.");
	if (status >= 500) return t("Zenflow is having trouble. Try again shortly.");
	return t("Something went wrong. Try again.");
}
