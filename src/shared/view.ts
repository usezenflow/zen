/** Active calendar view; drives the scheduling horizon. */
export type ViewMode = "day" | "week" | "month";

/** Placement grid, in minutes: flexible sessions start on it. */
export const SLOT_MINUTES = 30;

/** Grid of imported fixed times (school portal, LMS, phone calendar): real clocks, snapped outward to 15. */
export const FIXED_SLOT_MINUTES = 15;

/** Minutes in a day. */
export const DAILY_HORIZON = 1440;
