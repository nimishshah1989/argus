import type { FigureData } from '../../../ui/v2/figure-tile.js';
import { rateText, type PmComplianceView } from '../../analytics/pm-calendar-view.js';
import type { Translate } from '../figures/read.js';

const dayOf = (day: string, options: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );
const longDay = (day: string): string =>
  dayOf(day, { day: 'numeric', month: 'short', year: 'numeric' });
/** The window's first day: its year only when the last day falls in another year. */
const shortDay = (day: string, last: string): string =>
  day.slice(0, 4) === last.slice(0, 4)
    ? dayOf(day, { day: 'numeric', month: 'short' })
    : longDay(day);

/** The Planned work page, where both figures are worked out and their rows sit. */
export const PLANNED_WORK_HREF = '/analytics/pm';

/**
 * PM compliance and schedule compliance as the PM page's first two tiles (Bhaven's review PM4): the plant's two PM
 * figures, above the date cards. Each opens Planned work, where the figures are worked out. No target exists for
 * either, so neither is coloured; with nothing judged yet the tile says so instead of 0 %.
 */
export function complianceTiles(view: PmComplianceView | null, t: Translate): FigureData[] {
  if (view === null) return [];
  const link = { href: PLANNED_WORK_HREF, label: t('pmdates.compliance.open') };
  // "1 Jan to 23 Dec 2026", never the ISO days (23 Dec demo check).
  const window = { from: shortDay(view.from, view.to), to: longDay(view.to) };
  return [
    {
      id: 'pm-dates.pmCompliance',
      label: t('pm.compliance.pm'),
      value: view.empty ? '—' : rateText(view.pm.pct),
      sub: view.empty ? t('pmdates.compliance.none') : t('pmdates.compliance.pmSub', window),
      link,
    },
    {
      id: 'pm-dates.scheduleCompliance',
      label: t('pm.compliance.schedule'),
      value: view.empty ? '—' : rateText(view.schedule.pct),
      sub: view.empty ? t('pmdates.compliance.none') : t('pmdates.compliance.scheduleSub', window),
      link,
    },
  ];
}
