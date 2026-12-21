import type { CreateSessionInput } from "@/shared";

/** Most items one batch sends. */
export const MAX_BULK_SESSIONS = 50;

/** A create input with the reader's hints, which the server no longer reads. */
export type BulkCreateItem = CreateSessionInput & {
	planKey?: string;
	parts?: number;
	blocks?: { minutes: number; notBefore?: string }[];
	proposal?: unknown;
	policy?: string;
	allowOutsideWindow?: boolean;
};

export type BulkCreateItemResult = (
	| {
			index: number;
			status: "CREATED";
			id: string;
			scheduledStartTime: string | null;
			late?: boolean;
			/** Placed outside its stated hours: none fit before the deadline. */
			outside?: boolean;
			/** Placed before its not-before: nothing after it fit before the deadline. */
			early?: boolean;
			/** Every row this create wrote: split sittings or repeat days. */
			createdIds?: string[];
	  }
	| {
			index: number;
			status: "PROPOSED";
			proposedStart: string | null;
			proposedEnd: string | null;
			timezone: string;
			localStart?: string;
			warnings?: string[];
			late?: boolean;
			overlapsFixed?: boolean;
	  }
	| { index: number; status: "ERROR"; code: string; message: string }
) & { sitting?: { n: number; total: number } };

export interface BulkCreateSessionsInput {
	/** Propose each start without writing anything. */
	dryRun?: boolean;
	captureId?: string;
	items: BulkCreateItem[];
}

export interface BulkCreateSessionsResponse {
	dryRun: boolean;
	results: BulkCreateItemResult[];
}

export interface BulkDeleteItem {
	kind: "session" | "timetable" | "plan";
	id: string;
}
