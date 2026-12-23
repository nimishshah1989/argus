import type { TFunction } from 'i18next';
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

/**
 * The phase of a date's stage; `overdue` when its last allowed day is behind the plant's today. Cancelled has none. A
 * raised job nobody has started (`job` is still 'open') is agreed work, not work under way.
 */
export function pmPhase(stage: PmOccurrenceStage, overdue = false, job?: string): PmPhase | null {
  const phase = stage === 'in_progress' && job === 'open' ? 'agreed' : OF_STAGE[stage];
  if (phase === null || phase === 'done') return phase;
  return overdue ? 'late' : phase;
}

/**
 * The words for a stage, the flow board's own columns, on every PM screen. A raised job nobody has started is still
 * scheduled; one that waits is paused.
 */
export function pmStageKey(stage: PmOccurrenceStage, job?: string) {
  if (stage !== 'in_progress' || job === undefined) return `pmdates.stage.${stage}` as const;
  if (job === 'open') return 'pmdates.stage.job_not_started' as const;
  return job === 'waiting'
    ? ('pmdates.stage.job_paused' as const)
    : ('pmdates.stage.job_started' as const);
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

/** One pill as the key pill draws it: the word, its colour and its icon. */
export type StagePillData = { text: string; tone: PillTone; icon: IconName };

/** A PM job's own stage by its ticket's status, for a page that holds the job and not the date. */
export function jobStagePill(status: string, t: TFunction): StagePillData {
  const phase = pmPhase('in_progress', false, status) ?? 'working';
  return {
    text: t(pmStageKey('in_progress', status)),
    tone: PHASE_TONE[phase],
    icon: PHASE_ICON[phase],
  };
}

/** Past the last day the date allows (its day plus its tolerance), by the plant's today. */
export function pastAllowed(plannedOn: string, toleranceDays: number, today: string): boolean {
  const last = new Date(`${plannedOn}T00:00:00Z`);
  last.setUTCDate(last.getUTCDate() + toleranceDays);
  return last.toISOString().slice(0, 10) < today;
}

/**
 * The phase of a calendar entry: a stored date by its stage; a plan's projection (no date yet) waits like a proposed
 * date, or stands as agreed when production is not asked about its type; an open PM job no date holds is agreed work. Either is late once past its last allowed day.
 */
export function calendarPhase(
  item: {
    stage: PmOccurrenceStage | null;
    status: 'planned' | 'open';
    scheduledOn: string;
    toleranceDays: number;
    jobStatus?: string | undefined;
    direct?: true | undefined;
  },
  today: string,
): PmPhase | null {
  const overdue = pastAllowed(item.scheduledOn, item.toleranceDays, today);
  if (item.stage !== null) return pmPhase(item.stage, overdue, item.jobStatus);
  return pmPhase(item.status === 'open' || item.direct ? 'assigned' : 'proposed', overdue);
}
