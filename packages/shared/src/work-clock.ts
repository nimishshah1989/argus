/**
 * A work clock that ran this long without a pause was most likely left running (a technician went home without
 * pausing the ticket). The stored minutes are never changed; screens that show hands-on time say so beside the figure,
 * so a reader does not take "1 d 2 h" as real work (22 Dec sweep). Twelve hours is longer than any shift.
 */
export const LONG_CLOCK_MIN = 12 * 60;

/** Whether one stretch of minutes on one ticket is long enough that the clock was probably left running. */
export const longClock = (minutes: number | null | undefined): boolean =>
  typeof minutes === 'number' && minutes > LONG_CLOCK_MIN;
