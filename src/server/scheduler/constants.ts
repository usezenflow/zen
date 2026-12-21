/** Longest deadline a student may set, and the span a fixed repeat (DND, LECTURE) expands over. */
export const SCAN_CAP_DAYS = 120;
/** Span the placer plans flexible work over: a later deadline counts as this, and a repeating task expands over it. */
export const FLEX_CAP_DAYS = 30;
/** An undated task is due this many days from now. */
export const UNDATED_DUE_DAYS = 7;
/** A new task with no stated start prefers to start this long from now, on the sitting grid. */
export const LEAD_MINUTES = 60;

/** Most automatic prep plans one student gets in 24 hours. */
export const PREP_DAILY_CAP = 5;

/** A planned sitting: at least 30 min, at most 2 h, on the 30 min grid. */
export const SIT_MIN = 30;
export const SIT_MAX = 120;
/** Most sittings of one piece a day; mirrors the placer's cap in `services/bandit`. */
export const MAX_SITTINGS_PER_DAY = 3;
