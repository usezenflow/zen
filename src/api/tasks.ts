import type {
	BatchPreviewSessionsInput,
	BatchPreviewSessionsResponse,
	ContinueSessionResponse,
	CreateSessionInput,
	CreateSessionResponse,
	EditPreview,
	RemoveSessionResponse,
	SeriesPatch,
	SeriesPatchResponse,
	Session,
	SessionDetailResponse,
	SessionPreview,
	SessionsListResponse,
	SessionsSearchResponse,
	UpdateSessionInput,
	UpdateSessionResponse,
} from "@/shared";
import { addDays, format } from "date-fns";
import { sessionWindows } from "@/lib/month-date-math";
import { reportError } from "@/lib/palette/errors";
import { SAVE_TIMEOUT_MS } from "@/lib/save-error";
import { notifySessionsMutated } from "@/lib/session-cache";
import { api } from "./base";
import type { BulkCreateItem, BulkCreateSessionsInput, BulkCreateSessionsResponse, BulkDeleteItem } from "./bulk";

/** Sessions over any span: the backend takes 30 days a request, so the span is split and merged by id. */
export async function listSessionsSpan(from: Date, to: Date): Promise<Session[]> {
	const parts = await Promise.all(sessionWindows(from, to).map(([a, b]) => listSessions(a, b)));
	return [...new Map(parts.flatMap((p) => p.sessions).map((s) => [s.id, s])).values()];
}

/** The caller's sessions from any date whose title or room matches the words. */
export async function searchSessions(q: string): Promise<Session[]> {
	const { data } = await api.get("/sessions/search", { params: { q } });
	return (data.data as SessionsSearchResponse).sessions;
}

/** Sessions in the range. No status filter: the backend ignores status, so callers filter client-side. */
export async function listSessions(from: Date, to: Date): Promise<SessionsListResponse> {
	const { data } = await api.get("/sessions", {
		params: { from: format(from, "yyyy-MM-dd"), to: format(to, "yyyy-MM-dd") },
	});
	return data.data;
}

/** Title suggestions: the recent distinct titles that contain `q`, newest first. */
export async function listSessionSuggestions(q: string, limit = 10): Promise<Session[]> {
	const to = new Date();
	const { sessions } = await listSessions(addDays(to, -29), to);
	const seen = new Set<string>();
	return sessions
		.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
		.filter(
			(session) =>
				session.title.toLowerCase().includes(q.trim().toLowerCase()) && !seen.has(session.title.toLowerCase()) && !!seen.add(session.title.toLowerCase()),
		)
		.slice(0, limit);
}

/** Creates one session and notifies the calendar caches. */
export async function createSession(input: CreateSessionInput): Promise<CreateSessionResponse> {
	const { data } = await api.post("/sessions", input, {
		timeout: SAVE_TIMEOUT_MS,
	});
	notifySessionsMutated();
	return data.data;
}

/** One endpoint for every edit, drag and resize; a scheduled TASK's time change is logged server-side as a MOVE. */
export async function updateSession(id: string, input: UpdateSessionInput): Promise<UpdateSessionResponse> {
	const { data } = await api.patch(`/sessions/${encodeURIComponent(id)}`, input, { timeout: SAVE_TIMEOUT_MS });
	notifySessionsMutated();
	return data.data;
}

/** `POST /sessions/:id/preview`: what the same patch would save, with the tasks the placer moves. Nothing is written. */
export async function previewEdit(id: string, input: UpdateSessionInput): Promise<EditPreview> {
	const { data } = await api.post(`/sessions/${encodeURIComponent(id)}/preview`, input);
	return data.data;
}

/** One session's detail, with its prep sittings and course. */
export async function getSessionDetails(id: string): Promise<SessionDetailResponse> {
	const { data } = await api.get(`/sessions/${encodeURIComponent(id)}`);
	return data.data;
}

/** Deletes one session. */
export async function removeSession(id: string): Promise<RemoveSessionResponse> {
	const { data } = await api.delete(`/sessions/${encodeURIComponent(id)}`);
	notifySessionsMutated();
	return data.data;
}

/** Marks a session done. */
export async function completeSession(id: string): Promise<Session> {
	const { data } = await api.post(`/sessions/${encodeURIComponent(id)}/complete`);
	notifySessionsMutated();
	return data.data;
}

/** Cuts a session to what happened; the rest moves to a follow-up session. */
export async function continueSession(id: string): Promise<ContinueSessionResponse> {
	const { data } = await api.post(`/sessions/${encodeURIComponent(id)}/continue`);
	notifySessionsMutated();
	return data.data;
}

/** A line edit across a series; the reply's `planId` undoes it. */
export async function patchSeries(seriesId: string, input: SeriesPatch): Promise<SeriesPatchResponse> {
	const { data } = await api.patch(`/sessions/series/${encodeURIComponent(seriesId)}`, input, { timeout: SAVE_TIMEOUT_MS });
	notifySessionsMutated();
	return data.data;
}

/** Where a series edit would put the occurrences it changes or adds. Saves nothing. */
export async function previewSeries(seriesId: string, input: SeriesPatch): Promise<NonNullable<SeriesPatchResponse["spans"]>> {
	const { data } = await api.patch(`/sessions/series/${encodeURIComponent(seriesId)}`, { ...input, dryRun: true }, { timeout: SAVE_TIMEOUT_MS });
	return data.data.spans;
}

/** Reverts a steward plan whose changes have not started. */
export async function undoPlan(planId: string): Promise<{ planId: string; reverted: number }> {
	const { data } = await api.post(`/sessions/plans/${encodeURIComponent(planId)}/undo`);
	notifySessionsMutated();
	return data.data;
}

/** Creates each item in order; one failing item does not stop the rest. A dry run proposes nothing. */
export async function bulkCreateSessions(input: BulkCreateSessionsInput): Promise<BulkCreateSessionsResponse> {
	if (input.dryRun)
		return {
			dryRun: true,
			results: input.items.map((_, index) => ({ index, status: "PROPOSED", proposedStart: null, proposedEnd: null, timezone: "" })),
		};
	const results: BulkCreateSessionsResponse["results"] = [];
	for (const [index, item] of input.items.entries()) {
		try {
			const made = await createSession(toCreateInput(item));
			results.push({
				index,
				status: "CREATED",
				id: made.id,
				scheduledStartTime: made.scheduledStartTime,
				late: made.late,
				outside: made.outside,
				early: made.early,
				createdIds: made.createdIds,
			});
		} catch (error) {
			results.push({ index, status: "ERROR", code: "FAILED", message: reportError("add", error) });
		}
	}
	return { dryRun: false, results };
}

/** `POST /sessions/preview`: where `input` would land, nothing is written. */
export async function previewSession(input: CreateSessionInput): Promise<SessionPreview> {
	const { data } = await api.post("/sessions/preview", input);
	return data.data;
}

/** `POST /sessions/preview/batch`: where each item would land in order on one shared snapshot. */
export async function previewSessionsBatch(input: BatchPreviewSessionsInput): Promise<BatchPreviewSessionsResponse> {
	const { data } = await api.post("/sessions/preview/batch", input);
	return data.data;
}

/** The create body without the hints the server no longer reads. */
export function toCreateInput(item: BulkCreateItem): CreateSessionInput {
	const { planKey, parts, blocks, proposal, policy, allowOutsideWindow, ...input } = item;
	void [planKey, parts, blocks, proposal, policy, allowOutsideWindow];
	return input as CreateSessionInput;
}

const BULK_DELETE_CHUNK = 10;

/** Deletes sessions in small parallel chunks and returns how many went. Throws on the first failure. */
export async function removeBulk(items: BulkDeleteItem[]): Promise<number> {
	for (let i = 0; i < items.length; i += BULK_DELETE_CHUNK) {
		await Promise.all(items.slice(i, i + BULK_DELETE_CHUNK).map((item) => removeSession(item.id)));
	}
	return items.length;
}
