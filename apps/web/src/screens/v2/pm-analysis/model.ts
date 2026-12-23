import type { PmAnalysisReply, PmAnalysisRow } from '@uptimo/shared/pm-analysis';
import type { FigureData } from '../../../ui/v2/figure-tile.js';
import { formatMinutes } from '../../../ui/v2/format.js';

/** PM analytics as the page reads it (ADR 0315): pure, so the page draws and the tests read one answer. */

type T = (key: string, values?: Record<string, string | number>) => string;

/** Where each part of the page starts, for the figures at the top to lead to. */
export const SECTION = { categories: 'pm-analysis-categories', list: 'pm-analysis-list' } as const;

export const NOTHING = '–';

/** Some point of its checklist was left unticked. */
export const hasPointsLeft = (row: PmAnalysisRow): boolean =>
  row.points !== null && row.points.ticked < row.points.total;

/** A PM opens its report; a line of the plant's own log has no job, so it opens its machine. */
export const rowHref = (row: PmAnalysisRow): string =>
  row.ticketId === null ? `/analytics/machines/${row.machineId}` : `/desk/${row.ticketId}`;

export type CategoryLine = PmAnalysisReply['byCategory'][number];

/** The category whose PMs take longest on average, or null when none recorded a time. */
export const longestCategory = (reply: PmAnalysisReply): CategoryLine | null =>
  reply.byCategory.find((line) => line.category !== null && line.avgMinutes !== null) ?? null;

/** The four figures at the top; each leads to the part of the page that holds its rows (ADR 0060). */
export function pmAnalysisTiles(reply: PmAnalysisReply, t: T): FigureData[] {
  const { all } = reply;
  const longest = longestCategory(reply);
  const go = (to: keyof typeof SECTION) => ({ href: `#${SECTION[to]}`, label: t(`pman.go.${to}`) });
  const noPoints = all.withPoints === 0;
  return [
    {
      id: 'pman.points',
      label: t('pman.kpi.points'),
      value: all.tickedPct === null ? NOTHING : `${all.tickedPct}%`,
      sub: noPoints
        ? t('pman.kpi.points.none')
        : t('pman.kpi.points.sub', {
            ticked: all.pointsTicked,
            total: all.pointsTotal,
            n: all.withPoints,
          }),
      link: go('list'),
    },
    {
      id: 'pman.left',
      label: t('pman.kpi.left'),
      value: noPoints ? NOTHING : String(all.someUnticked),
      sub: noPoints ? t('pman.kpi.points.none') : t('pman.kpi.left.sub', { n: all.withPoints }),
      ...(noPoints
        ? {}
        : { status: all.someUnticked > 0 ? ('watch' as const) : ('good' as const) }),
      link: go('list'),
    },
    {
      id: 'pman.time',
      label: t('pman.kpi.time'),
      value: all.avgMinutes === null ? NOTHING : formatMinutes(all.avgMinutes),
      sub:
        all.avgMinutes === null
          ? t('pman.kpi.time.none')
          : t('pman.kpi.time.sub', { timed: all.timed, pms: all.pms }),
      link: go('categories'),
    },
    {
      id: 'pman.longest',
      label: t('pman.kpi.longest'),
      value: longest ? formatMinutes(longest.avgMinutes) : NOTHING,
      sub: longest
        ? t('pman.kpi.longest.sub', { category: longest.category ?? '', n: longest.timed })
        : t('pman.kpi.time.none'),
      link: go('categories'),
    },
  ];
}
