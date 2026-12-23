/**
 * A work clock that ran this long without a pause was most likely left running (a technician went home without
 * pausing the ticket). The stored minutes are never changed; screens that show hands-on time say so beside the figure,
 * so a reader does not take "1 d 2 h" as real work (22 Dec sweep). Twelve hours is longer than any shift.
 */
export const LONG_CLOCK_MIN = 12 * 60;

/** Whether one stretch of minutes on one ticket is long enough that the clock was probably left running. */
export const longClock = (minutes: number | null | undefined): boolean =>
  typeof minutes === 'number' && minutes > LONG_CLOCK_MIN;

/** The WhatsApp message and the ticket PDF are English text (no catalogue): the same words the screens show. */
export const LEFT_RUNNING_NOTE = 'includes a clock left running over 12 h';

/** "Asha Rao (Lead) 1 d 3 h", with ", includes a clock left running over 12 h" when one stretch ran over 12 h. */
export function workedLine(
  person: { name: string; role?: string | null; minutes: number; ranOn?: boolean },
  duration: (minutes: number) => string,
): string {
  const base = `${person.name}${person.role ? ` (${person.role})` : ''} ${duration(person.minutes)}`;
  return person.ranOn ? `${base}, ${LEFT_RUNNING_NOTE}` : base;
}
