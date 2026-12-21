import { BadRequestException } from "../nest";
import { seriesNextDays, type SeriesPatch } from "@/shared";
import type { Session } from "../generated/prisma";
import { minutesToUtc } from "../common/utils";
import { localDateStr, localMinutesOfDay } from "../scheduler/time";

/** The most rows one series holds. */
export const MAX_SERIES_ROWS = 60;

/** The columns a series change reads. */
export type SeriesRow = Pick<
  Session,
  | "id"
  | "type"
  | "scheduledStartTime"
  | "durationMinutes"
  | "completedAt"
  | "detached"
>;

export interface SeriesEdit {
  row: SeriesRow;
  startMs: number;
  durationMinutes: number;
}

export interface SeriesAdd {
  /** Local `YYYY-MM-DD`. */
  day: string;
  startMs: number;
  durationMinutes: number;
}

export interface SeriesChanges {
  edits: SeriesEdit[];
  removed: SeriesRow[];
  added: SeriesAdd[];
}

const startOf = (r: SeriesRow) => (r.scheduledStartTime as Date).getTime();

/** The row new occurrences copy from: the last one not detached, else the last one. */
export function templateOf<T extends SeriesRow>(rows: T[]): T {
  const live = rows.filter((r) => !r.detached);
  return live.length ? live[live.length - 1] : rows[rows.length - 1];
}

/**
 * The occurrence changes of a series patch. `rows` are the series' live rows,
 * earliest first. Completed rows never change. Series-wide scopes also skip
 * detached rows. `until` on `following` removes the days after it; `count`
 * removes the rows after the first `count`. Growth adds rows on the series'
 * pattern after the last row, up to `MAX_SERIES_ROWS` in total.
 */
export function seriesChanges(
  rows: SeriesRow[],
  from: SeriesRow,
  patch: SeriesPatch,
  tz: string,
): SeriesChanges {
  const day = (r: SeriesRow) => localDateStr(r.scheduledStartTime as Date, tz);
  const last = rows[rows.length - 1];
  if (patch.scope === "one" && (patch.until || patch.count))
    throw new BadRequestException(
      "A single occurrence takes no until or count",
    );
  if (patch.scope === "range" && !patch.until)
    throw new BadRequestException("A range needs until");
  if (patch.scope === "range" && patch.until! < day(from))
    throw new BadRequestException("until is before the range starts");

  const inScope = (r: SeriesRow) => {
    if (patch.scope === "one") return r.id === from.id;
    if (startOf(r) < startOf(from)) return false;
    return patch.scope !== "range" || day(r) <= patch.until!;
  };
  const editable = (r: SeriesRow) =>
    !r.completedAt && (patch.scope === "one" || !r.detached);

  const removed = new Set<SeriesRow>();
  if (patch.scope === "following" && patch.until)
    for (const r of rows)
      if (inScope(r) && editable(r) && day(r) > patch.until) removed.add(r);
  if (patch.count) {
    const kept = rows.filter((r) => !removed.has(r));
    for (const r of kept.slice(patch.count))
      if (!r.completedAt && !r.detached) removed.add(r);
  }

  const days = rows.map(day);
  // shortcut: a `until` past the last day asks for at most 61 - rows candidates, so the cap check below catches any more.
  const grow = patch.count
    ? seriesNextDays(days, patch.count - rows.length)
    : patch.scope === "following" && patch.until && patch.until > day(last)
      ? seriesNextDays(days, MAX_SERIES_ROWS + 1 - rows.length).filter(
          (d) => d <= patch.until!,
        )
      : [];
  if (grow.length && rows.length - removed.size + grow.length > MAX_SERIES_ROWS)
    throw new BadRequestException(
      `A series has at most ${MAX_SERIES_ROWS} sittings`,
    );

  const template = templateOf(rows);
  const clock = patch.startTime
    ? clockMinutes(patch.startTime)
    : localMinutesOfDay(template.scheduledStartTime as Date, tz);
  const added = grow.map((d) => ({
    day: d,
    startMs: minutesToUtc(d, clock, tz).getTime(),
    durationMinutes: patch.durationMinutes ?? template.durationMinutes,
  }));

  const edits: SeriesEdit[] = [];
  for (const r of rows) {
    if (removed.has(r) || !inScope(r) || !editable(r)) continue;
    const startMs = patch.startTime
      ? minutesToUtc(day(r), clockMinutes(patch.startTime), tz).getTime()
      : startOf(r);
    const durationMinutes = patch.durationMinutes ?? r.durationMinutes;
    if (startMs !== startOf(r) || durationMinutes !== r.durationMinutes)
      edits.push({ row: r, startMs, durationMinutes });
  }
  return { edits, removed: [...removed], added };
}

const clockMinutes = (hhmm: string) =>
  Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
