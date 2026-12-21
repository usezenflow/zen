/** A press shorter than this is a tap: listening stays on after the release. */
export const TAP_MS = 250;

/** Whether the release ends listening: a hold does, a tap leaves it on. */
export const releaseStops = (heldMs: number): boolean => heldMs >= TAP_MS;
