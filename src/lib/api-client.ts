import axios, { isAxiosError } from "axios";
import { localAdapter } from "@/lib/local-api";
import { t } from "./i18n";

/** The app's HTTP client. Every request is answered on the phone by `src/server` through `localAdapter`: no network, no login. */
export const api = axios.create({ adapter: localAdapter, timeout: 30000 });

// Server messages are English keys; show them in the app's language.
api.interceptors.response.use(undefined, async (error) => {
	if (isAxiosError(error) && error.response?.data && typeof error.response.data === "object") {
		const body = error.response.data;
		if (typeof body.message === "string") body.message = t(body.message);
		else if (Array.isArray(body.message)) body.message = body.message.map((message: unknown) => (typeof message === "string" ? t(message) : message));
	}
	return Promise.reject(error);
});

/** Kept for callers from the server days: there is no cookie to restore. */
export async function restoreSessionCookie() {}

/** The local server is always there. */
export async function serverIsReady(): Promise<boolean> {
	return true;
}

/** Nothing to clear: the one local user never signs out. */
export async function clearSession() {}
