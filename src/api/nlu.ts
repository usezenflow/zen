import type { EditFields, EditRequest, ReaderResult, ReadRequest } from "@/shared";
import { api } from "./base";

/** `POST /nlu/read`: the rule reader on the phone turns text into items, mentions and drops. */
export async function readText(req: ReadRequest): Promise<ReaderResult> {
	const { data } = await api.post("/nlu/read", req);
	return data.data;
}

/** `POST /nlu/edit`: the words of the edit sheet's line as fields. `{}` when not understood. */
export async function editText(req: EditRequest): Promise<EditFields> {
	const { data } = await api.post("/nlu/edit", req);
	return data.data;
}
