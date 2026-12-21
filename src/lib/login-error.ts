/** What a failed `POST /auth/student` tells the user: a wrong password, Online down, or no network. */
export type LoginFailure = "wrong" | "upstream" | "offline";

/** A 400 or 401 is a wrong password; no response is offline; any other failure is Online's to fix. */
export function loginFailure(error: { response?: { status: number } }): LoginFailure {
	const status = error.response?.status;
	if (status === undefined) return "offline";
	if (status === 400 || status === 401) return "wrong";
	return "upstream";
}
