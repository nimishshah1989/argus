/**
 * What the month calendar is given and says back. Kept apart from the calendar itself (`month-calendar.tsx`), which is
 * the one file that names the calendar library and is only ever reached through a lazy `import()` (ADR 0009 R1).
 */

import type { IconName } from '../icons.js';

/** One all-day job on the grid: the code it prints, its plant day and what a screen reader hears. */
export type CalendarEvent = {
  id: string;
  /** What the chip prints (a machine code). */
  code: string;
  /** What is done, where the code alone does not say (a PM of another type than the full one); printed small after it. */
  kind?: string;
  /** The plant day, `YYYY-MM-DD`. */
  day: string;
  /** An open job (a clock) rather than a planned one (a wrench). */
  open: boolean;
  /** A PM date already over: done (a tick, in the gain colour) or missed (a cross, in the loss colour). It is not moved. */
  ended?: 'done' | 'missed';
  /** Another job shares its day: marked by an icon, a dotted underline and the words in `aria`. */
  crowded: boolean;
  /** A started job is not draggable: the server would refuse it and the chip would snap back. */
  movable: boolean;
  /** `date, status` said after the code, for a screen reader. */
  aria: string;
  /**
   * The chip's colour by where the job stands (Nimish 23 Dec: waiting, agreed, done, late), with its own icon so
   * colour never says it alone. Absent: the plain planned look, and the icon from `open` and `ended`.
   */
  look?: { tone: CalendarTone; icon: IconName };
};

/** The tones a chip may take: the v2 meaning colours. */
export type CalendarTone = 'risk' | 'plan' | 'gain' | 'loss';

/** The grid's six weeks, both ends inclusive plant days. */
export type CalendarRange = { from: string; to: string };

/** The grid's inclusive range from the library's own dates: its `end` is exclusive, ours is not. */
export function gridRange(start: string, endExclusive: string): CalendarRange {
  const end = new Date(Date.parse(`${endExclusive.slice(0, 10)}T00:00:00Z`) - 86_400_000);
  return { from: start.slice(0, 10), to: end.toISOString().slice(0, 10) };
}

export type CalendarWords = {
  /** The grid's name for a screen reader. */
  label: string;
  /** The button that goes back to the plant's today. */
  today: string;
  /** What a day's number does when it can be pressed; `{date}` is the day. */
  openDay?: string;
};
