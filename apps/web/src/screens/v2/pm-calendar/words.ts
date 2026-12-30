import type { TFunction } from 'i18next';
import { fill } from '../../../i18n/fill.js';
import { PHASE_ICON, PHASE_TONE, PM_PHASES } from '../pm-phase.js';
import type { PmCalendarWords } from './model.js';

const tableWords = (t: TFunction, title: string, search: string) => ({
  title,
  search,
  showing: t('v2p.showing'),
  noResults: t('v2p.noResults'),
  open: t('v2p.open'),
});

function jobsWords(t: TFunction, n: number): PmCalendarWords['jobs'] {
  return {
    ...tableWords(t, t('pm.calendar.jobs.title'), fill(t('v2p.pm.jobs.search'), { n })),
    // No job at all this month: say so, not the filter's "Nothing matches this filter" (29 Dec polish).
    ...(n === 0 ? { noResults: t('pm.calendar.jobs.none') } : {}),
    sub: t('pm.calendar.jobs.hint'),
    columns: {
      machine: t('v2p.machine'),
      job: t('v2p.pm.col.job'),
      planned: t('v2p.pm.col.planned'),
      due: t('v2p.pm.col.due'),
      tolerance: t('v2p.pm.col.tolerance'),
      status: t('v2p.pm.col.status'),
      action: t('v2p.pm.col.action'),
    },
    filters: {
      all: t('v2p.all'),
      crowded: t('v2p.pm.jobs.crowded'),
      open: t('pm.calendar.legend.open'),
      planned: t('pm.calendar.legend.planned'),
    },
    moveDate: t('pm.calendar.moveDate'),
    fixed: {
      started: t('pm.calendar.fixed.started'),
      done: t('pm.calendar.fixed.done'),
      missed: t('pm.calendar.fixed.missed'),
      other: t('pm.calendar.fixed.other'),
    },
  };
}

const moveWords = (t: TFunction): PmCalendarWords['move'] => ({
  title: t('pm.calendar.moveSheet.title', { machine: '{machine}' }),
  now: t('pm.calendar.moveSheet.now', { date: '{date}' }),
  label: t('pm.calendar.moveSheet.label'),
  confirm: t('pm.calendar.moveSheet.confirm'),
  cancel: t('v2p.pm.move.cancel'),
  saving: t('v2p.pm.move.saving'),
  needDate: t('v2p.pm.move.needDate'),
  moved: t('pm.calendar.moved', { machine: '{machine}', date: '{date}' }),
  refused: t('pm.calendar.refused'),
  offline: t('v2p.pm.move.offline'),
});

/** The month's checks (ADR 0278). */
const checkWords = (t: TFunction): PmCalendarWords['checks'] => ({
  ...tableWords(t, t('pmtypes.checks.title'), t('pmtypes.checks.search')),
  sub: t('pmtypes.checks.sub'),
  columns: {
    day: t('pmtypes.checks.day'),
    name: t('pmtypes.checks.name'),
    machines: t('pmtypes.checks.machines'),
    done: t('pmtypes.checks.done'),
    notOk: t('pmtypes.checks.notOk'),
  },
});

/**
 * Every word the PM calendar prints beyond the engine's own text, from the catalogue in the reader's language. The
 * calendar's long-standing words (legend, spread, move) are v1's `pm.*` keys, kept so a word is said one way.
 */
export function pmCalendarWords(
  t: TFunction,
  counts: { jobs: number; spread: number },
): PmCalendarWords {
  return {
    why: t('v2p.why'),
    calendar: {
      title: t('pm.screen.calendar'),
      loading: t('pm.calendar.loading'),
      empty: t('pm.calendar.empty'),
      today: t('pm.calendar.today'),
    },
    legend: {
      label: t('pm.calendar.legend'),
      planned: t('pm.calendar.legend.planned'),
      open: t('pm.calendar.legend.open'),
      crowded: t('pm.calendar.legend.crowded'),
      looks: [
        ...PM_PHASES.map((id) => ({
          id,
          tone: PHASE_TONE[id],
          icon: PHASE_ICON[id],
          text: t(`pmdates.phase.${id}`),
        })),
      ],
    },
    judged: {
      title: t('v2p.pm.judged.title'),
      sub: t('v2p.pm.judged.sub'),
      none: t('pm.compliance.empty'),
      noFigure: t('pm.calendar.noFigure'),
    },
    spread: {
      ...tableWords(
        t,
        t('pm.calendar.spread.title'),
        fill(t('v2p.pm.spread.search'), { n: counts.spread }),
      ),
      columns: {
        machine: t('v2p.machine'),
        planned: t('v2p.pm.col.planned'),
        free: t('v2p.pm.col.free'),
        action: t('v2p.pm.col.action'),
      },
      noFreeDay: t('pm.calendar.noFreeDay'),
    },
    jobs: jobsWords(t, counts.jobs),
    checks: checkWords(t),
    move: moveWords(t),
  };
}
