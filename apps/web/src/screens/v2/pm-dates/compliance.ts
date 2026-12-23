import type { FigureData } from '../../../ui/v2/figure-tile.js';
import { rateText, type PmComplianceView } from '../../analytics/pm-calendar-view.js';
import type { Translate } from '../figures/read.js';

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
  const window = { from: view.from, to: view.to };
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
