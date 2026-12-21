import type { BulkCreateItem, BulkCreateItemResult } from "@/api/bulk";

/** Flexible items: a TASK, or an ASSIGNMENT with no start. The engine places them. */
export const isFlexibleItem = (item: { type: string; startsAt?: string | null }): boolean =>
	item.type === "TASK" || (item.type === "ASSIGNMENT" && !item.startsAt);

export interface Placed {
	title: string;
	/** Minutes of the item, for the palette history. */
	minutes: number;
	/** Input item index; a split task has one per sitting. */
	index: number;
	/** Session id, or null when the item was not created. */
	id: string | null;
	/** Every row of the item, for Undo; empty when not created. */
	ids: string[];
	start: Date | null;
	/** Placed outside the window asked for, or off the asked start. */
	moved: boolean;
	outside: boolean;
	early: boolean;
}

/** One entry per bulk result, in order. Item titles and asked starts come from `items` by `index`. */
export function placedOf(items: BulkCreateItem[], results: BulkCreateItemResult[]): Placed[] {
	return results.map((result) => {
		const item = items[result.index];
		const asked = item && "scheduledStartTime" in item ? item.scheduledStartTime : undefined;
		if (result.status !== "CREATED")
			return {
				title: item?.title ?? "",
				minutes: item?.durationMinutes ?? 60,
				index: result.index,
				id: null,
				ids: [],
				start: null,
				moved: false,
				outside: false,
				early: false,
			};
		const start = result.scheduledStartTime ? new Date(result.scheduledStartTime) : null;
		return {
			title: item?.title ?? "",
			minutes: item?.durationMinutes ?? 60,
			index: result.index,
			id: result.id,
			ids: result.createdIds ?? [result.id],
			start,
			moved: !!asked && !!start && Date.parse(asked) !== start.getTime(),
			outside: !!result.outside,
			early: !!result.early,
		};
	});
}
