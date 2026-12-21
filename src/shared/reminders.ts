import { z } from "zod";

/** Most alarms a session holds, as in Apple Calendar. */
export const MAX_SESSION_REMINDERS = 2;
/** Four weeks before start: the furthest a session alarm can be. */
export const MAX_REMINDER_MINUTES = 40320;

const offset = z.number().int().min(0).max(MAX_REMINDER_MINUTES);

/**
 * A session's alarms in minutes before start, largest first. `[]` uses the
 * user's default. Older clients send `null` (`[]`) or one number (`[n]`).
 */
export const sessionRemindersSchema = z
  .union([offset, z.array(offset), z.null()])
  .transform((v) => (v === null ? [] : [v].flat()).sort((a, b) => b - a))
  .pipe(
    z
      .array(offset)
      .max(MAX_SESSION_REMINDERS)
      .refine((xs) => new Set(xs).size === xs.length, "Reminders must be distinct"),
  );
