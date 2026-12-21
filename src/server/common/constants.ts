export const DAILY_HORIZON = 24 * 60;
/** Placement grid: flexible sessions start on it. Lengths are multiples of 5. */
export const TIME_GRANULARITY = 30;
/** Grid of imported fixed times: real clocks, snapped outward to 15. */
export const FIXED_GRANULARITY = 15;
/** A session this short is a placeholder sliver: it never blocks placement. */
export const SLIVER_MINUTES = 15;

/** AES-256-GCM: 96-bit IV (NIST SP 800-38D), 256-bit key. */
export const IV_RANDOM_BYTES_SIZE = 12;
export const KEY_RANDOM_BYTES_SIZE = 32;
export const ENCRYPTION_ALGORITHM = "aes-256-gcm";

/** Identifies Zenflow to DLU and the LMS. Never a browser string. */
export const UPSTREAM_USER_AGENT = "Zenflow/1.0 (+https://usezenflow.com)";
