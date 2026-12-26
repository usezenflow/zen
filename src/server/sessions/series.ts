import { BadRequestException } from "../nest";
import { MAX_SERIES_ROWS, seriesDayChanges, type SeriesPatch } from "@/shared";
import type { Session } from "../generated/prisma";
import { minutesToUtc } from "../common/utils";
import { localDateStr, localMinutesOfDay } from "../scheduler/time";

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
 * detached rows. zen: on `following`, `start`, `until`, `count`, `byday` and `skip` decide the
 * days (`seriesDayChanges`); no row is added at or before `now`.
 */
export function seriesChanges(
  rows: SeriesRow[],
  from: SeriesRow,
  patch: SeriesPatch,
  tz: string,
  now = new Date(),
): SeriesChanges {
  const day = (r: SeriesRow) => localDateStr(r.scheduledStartTime as Date, tz);
  const ruled = !!(patch.start || patch.until || patch.count || patch.byday || patch.skip);
  if (patch.scope === "one" && ruled)
    throw new BadRequestException(
      "A single occurrence takes no until or count",
    );
  if (patch.byday && !patch.byday.length)
    throw new BadRequestException("A series needs a weekday");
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
    !r.completedAt &&
    (patch.scope === "one" ||
      r.id === patch.alsoId ||
      // zen: a sitting already begun is history, done or not, unless the edit was made on it
      r.id === from.id ||
      (!r.detached && startOf(r) > now.getTime()));

  const { drop, add } =
    patch.scope === "following" && ruled
      ? seriesDayChanges(rows.map(day), day(from), patch)
      : { drop: new Set<string>(), add: [] };
  const removed = new Set(
    rows.filter((r) => drop.has(day(r)) && inScope(r) && editable(r)),
  );
  if (add.length && rows.length - removed.size + add.length > MAX_SERIES_ROWS)
    throw new BadRequestException(
      `A series has at most ${MAX_SERIES_ROWS} sittings`,
    );

  const template = templateOf(rows);
  const clock = patch.startTime
    ? clockMinutes(patch.startTime)
    : localMinutesOfDay(template.scheduledStartTime as Date, tz);
  const added = add
    .map((d) => ({
      day: d,
      startMs: minutesToUtc(d, clock, tz).getTime(),
      durationMinutes: patch.durationMinutes ?? template.durationMinutes,
    }))
    .filter((a) => a.startMs > now.getTime());

  const edits: SeriesEdit[] = [];
  for (const r of rows) {
    if (removed.has(r) || !inScope(r) || !editable(r)) continue;
    const moved = patch.startTime
      ? minutesToUtc(day(r), clockMinutes(patch.startTime), tz).getTime()
      : startOf(r);
    // zen: a new clock never puts a sitting at or before now; a one-scope edit keeps its explicit clock
    const startMs = moved <= now.getTime() && patch.scope !== "one" ? startOf(r) : moved;
    const durationMinutes = patch.durationMinutes ?? r.durationMinutes;
    if (startMs !== startOf(r) || durationMinutes !== r.durationMinutes)
      edits.push({ row: r, startMs, durationMinutes });
  }
  return { edits, removed: [...removed], added };
}

const clockMinutes = (hhmm: string) =>
  Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
