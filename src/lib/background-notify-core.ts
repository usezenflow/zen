import type { NotificationDto } from "@/shared";

/**
 * Unread rows raised after `since`. With no baseline yet, nothing: the first
 * run only seeds the baseline so an old inbox doesn't fire all at once.
 * Oldest first, so the baseline can follow each posted row.
 */
export function unseenNotifications(items: NotificationDto[], since: string | null): NotificationDto[] {
	if (!since) return [];
	const cutoff = Date.parse(since);
	return items.filter((n) => !n.readAt && Date.parse(n.sentAt) > cutoff).sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt));
}

/** One system identifier per row: posting the row again replaces it instead of showing it twice. */
export const noticeIdentifier = (id: string) => `zenflow-notice-${id}`;

/** Newest instant of `a` and `b` (ISO-8601); `b` may be null. */
export function latestInstant(a: string, b: string | null): string {
	return b && Date.parse(b) > Date.parse(a) ? b : a;
}
