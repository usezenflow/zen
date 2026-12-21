import type { EditFields, EditRequest, NluUsage, ReaderResult, ReadRequest } from "@/shared";
import { api } from "./base";

/** `POST /nlu/read`: the server reads text with a model into items, mentions and drops. */
export async function readText(req: ReadRequest): Promise<ReaderResult> {
	const { data } = await api.post("/nlu/read", req);
	return data.data;
}

/** `POST /nlu/edit`: the words of the edit sheet's line as fields. `{}` when not understood. */
export async function editText(req: EditRequest): Promise<EditFields> {
	const { data } = await api.post("/nlu/edit", req);
	return data.data;
}

/** `GET /nlu/usage`: the share of the day and week AI windows used, 0 to 100. */
export async function getUsage(): Promise<NluUsage> {
	const { data } = await api.get("/nlu/usage");
	return data.data;
}
