import { SESSION_TYPES } from "./session.dto";

/** Largest `from`..`to` window, both ends inclusive. */
export const MAX_RANGE_DAYS = 30;

const csv = ({ value }: { value: unknown }) =>
  typeof value === "string"
    ? value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : value;

/** `GET /sessions`: sessions in a date range (user's timezone, both ends inclusive). */
export class ListSessionsDto {
  from!: string;

  to!: string;

  types?: (typeof SESSION_TYPES)[number][];
}
