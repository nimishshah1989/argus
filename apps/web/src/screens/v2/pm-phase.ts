import type { PmOccurrenceStage } from '@uptimo/shared';
import type { IconName } from '../../ui/v2/icons.js';
import type { PillTone } from '../../ui/v2/key-pill.js';

/**
 * Where a PM date stands, in the five steps the plant talks about (Nimish, 23 Dec): waiting for production to agree,
 * agreed, being worked, done, and late. One colour and one icon each, the same on the PM calendar, the PM list and a
 * date's own page, and always with its word: colour is never the only sign. Late is a missed date, or one past its last
 * allowed day and not done; it wins over every other step but done.
 */
export const PM_PHASES = ['waiting', 'agreed', 'working', 'done', 'late'] as const;
export type PmPhase = (typeof PM_PHASES)[number];

const OF_STAGE: Record<PmOccurrenceStage, PmPhase | null> = {
  proposed: 'waiting',
  notified: 'waiting',
  confirmed: 'agreed',
  locked: 'agreed',
  assigned: 'agreed',
  in_progress: 'working',
  done: 'done',
  missed: 'late',
  cancelled: null,
};

/** The phase of a date's stage; `overdue` when its last allowed day is behind the plant's today. Cancelled has none. */
export function pmPhase(stage: PmOccurrenceStage, overdue = false): PmPhase | null {
  const phase = OF_STAGE[stage];
  if (phase === null || phase === 'done') return phase;
  return overdue ? 'late' : phase;
}

export const PHASE_TONE: Record<PmPhase, PillTone> = {
  waiting: 'risk',
  agreed: 'plan',
  working: 'plan',
  done: 'gain',
  late: 'loss',
};

export const PHASE_ICON: Record<PmPhase, IconName> = {
  waiting: 'clock',
  agreed: 'decision',
  working: 'wrench',
  done: 'check',
  late: 'alert',
};

/** Past the last day the date allows (its day plus its tolerance), by the plant's today. */
export function pastAllowed(plannedOn: string, toleranceDays: number, today: string): boolean {
  const last = new Date(`${plannedOn}T00:00:00Z`);
  last.setUTCDate(last.getUTCDate() + toleranceDays);
  return last.toISOString().slice(0, 10) < today;
}

/** A PM held up by an open breakdown on its machine (Nimish 23 Dec): the late colour, with its own icon and words. */
export const MACHINE_DOWN = { tone: 'loss', icon: 'stop' } as const;

/**
 * The phase of a calendar entry: a stored date by its stage; a plan's projection (no date yet) waits like a proposed
 * date; an open PM job no date holds is agreed work. Either is late once past its last allowed day.
 */
export function calendarPhase(
  item: {
    stage: PmOccurrenceStage | null;
    status: 'planned' | 'open';
    scheduledOn: string;
    toleranceDays: number;
  },
  today: string,
): PmPhase | null {
  const overdue = pastAllowed(item.scheduledOn, item.toleranceDays, today);
  if (item.stage !== null) return pmPhase(item.stage, overdue);
  return pmPhase(item.status === 'open' ? 'assigned' : 'proposed', overdue);
}
