import type { SessionsSearchQuery } from "@/shared";

/** `GET /sessions/search`: a non-blank query, matched across every date. */
export class SearchSessionsDto implements SessionsSearchQuery {
  q!: string;
}
