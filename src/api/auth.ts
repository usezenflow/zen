import type { StudentLogin, User } from "@/shared";
import { api } from "./base";

/** Signs in with the student ID and the Online password. */
export async function loginStudent(input: StudentLogin): Promise<User> {
	const { data } = await api.post("/auth/student", input, {
		headers: {
			"x-timezone": Intl.DateTimeFormat().resolvedOptions().timeZone,
		},
	});
	return data.data;
}

export async function logout() {
	await api.post("/auth/logout");
}

export async function me(): Promise<User | null> {
	const { data } = await api.get("/auth/me");
	return data.data;
}
