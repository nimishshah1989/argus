import type { TFunction } from 'i18next';
import type { FlowMonth, FlowStat } from '@uptimo/domain/workflow';
import { formatMinutes } from '../../../ui/v2/format.js';
import { hours, median } from './model.js';

/** One of the month's figures; `quietAs` names the figure whose emptiness hides it (nobody logged work yet). */
export type Fact = { id: string; quietAs: string; label: string; value: string; basis: string };

/** A stat's average, or a dash when no row had a time. */
const average = (stat: FlowStat): string =>
  stat.coverage.rows === 0 ? '—' : formatMinutes(stat.avgMin);

/**
 * The month's figures in the old page's order (Bhaven's review row 69): average and median time to start, average and
 * median hands-on repair, breakdowns raised, jobs paused, jobs handed over, crew jobs, hours logged.
 */
export const factsOf = (t: TFunction, m: FlowMonth['metrics']): Fact[] => [
  ...timeFacts(t, m),
  ...countFacts(t, m),
];

/** The four times: average and median to start, average and median hands-on. */
function timeFacts(t: TFunction, m: FlowMonth['metrics']): Fact[] {
  const cover = (c: { rows: number; of: number }) => t('wflow.k.coverage', c);
  return [
    {
      id: 'responseAvg',
      quietAs: 'response',
      label: t('teamReview.flow.responseAvg'),
      value: average(m.response),
      basis: cover(m.response.coverage),
    },
    {
      id: 'response',
      quietAs: 'response',
      label: t('wflow.k.response'),
      value: median(m.response),
      basis: cover(m.response.coverage),
    },
    {
      id: 'handsOnAvg',
      quietAs: 'handsOn',
      label: t('teamReview.flow.handsOnAvg'),
      value: average(m.handsOn),
      basis: cover(m.handsOn.coverage),
    },
    {
      id: 'handsOn',
      quietAs: 'handsOn',
      label: t('wflow.k.handsOn'),
      value: median(m.handsOn),
      basis: cover(m.handsOn.coverage),
    },
  ];
}

/** The counts: raised, paused, handed over, crew jobs and hours logged. */
function countFacts(t: TFunction, m: FlowMonth['metrics']): Fact[] {
  return [
    {
      id: 'raised',
      quietAs: 'raised',
      label: t('wflow.k.raised'),
      value: String(m.raised),
      basis: t('wflow.k.raised.basis', { closed: m.closed, cancelled: m.cancelled }),
    },
    {
      id: 'paused',
      quietAs: 'paused',
      label: t('wflow.k.paused'),
      value: String(m.pausedJobs),
      basis: t('wflow.k.paused.basis', { pauses: m.pauses, handed: m.handedOver }),
    },
    {
      id: 'handed',
      quietAs: 'paused',
      label: t('teamReview.flow.handed'),
      value: String(m.handedOver),
      basis: t('teamReview.flow.handed.basis'),
    },
    {
      id: 'shared',
      quietAs: 'shared',
      label: t('wflow.k.shared'),
      value: String(m.sharedJobs),
      basis: t('wflow.k.shared.basis'),
    },
    {
      id: 'logged',
      quietAs: 'logged',
      label: t('wflow.k.logged'),
      // A tile figure carries its unit, as "21 min" beside it does.
      value: `${hours(m.loggedMin)} h`,
      basis: t('wflow.k.logged.basis', { people: m.peopleLogging }),
    },
  ];
}
