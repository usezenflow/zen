import type { SeriesPatch, SeriesScope, SeriesText } from "@/shared";

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
/** `HH:mm` on the 15 minute grid. */
const CLOCK_PATTERN = /^([01]\d|2[0-3]):(00|15|30|45)$/;

/** A line edit across a series: the row it was made on, its scope and the change. */
export class SeriesPatchDto implements SeriesPatch {
  fromSessionId!: string;

  scope!: SeriesScope;

  until?: string;

  start?: string;

  count?: number;

  byday?: number[];

  alsoId?: string;

  skip?: string[];

  text?: SeriesText;

  restore?: ({ id: string } & SeriesText)[];

  startTime?: string;

  durationMinutes?: number;

  dryRun?: boolean;
}
