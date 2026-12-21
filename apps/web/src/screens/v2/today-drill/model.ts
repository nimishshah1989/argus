import type { TFunction } from 'i18next';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { fill } from '../../../i18n/fill.js';
import type { Drill } from '../../../ui/v2/drill.js';
import { entryPage, type EntryFilters, type EntryKind } from './entries.js';
import { bdFreePage, perMachinePage } from './machine-pages.js';
import { availPage, bdpctPage, dailyPage } from './pages.js';
import { drillsOf, freeOf, type DrillKind } from './read.js';
import type { DrillPage } from './shape.js';

/** Which drill-down page to draw from the figures reply and the address, with the rows behind its cards wired. */

const ENTRY_KINDS: readonly string[] = ['bdcount', 'downtime', 'nodt'];
export const isEntryKind = (kind: DrillKind): kind is EntryKind => ENTRY_KINDS.includes(kind);

export function filtersFrom(params: URLSearchParams): EntryFilters {
  const sort = params.get('sort');
  return {
    month: params.get('month') ?? '',
    cell: params.get('cell') ?? '',
    category: params.get('category') ?? '',
    code: params.get('code') ?? '',
    sort: sort === 'date' || sort === 'hours' ? sort : '',
  };
}

function pageOf(
  kind: DrillKind,
  reply: FiguresReply,
  params: URLSearchParams,
  t: TFunction,
): DrillPage | null {
  if (kind === 'bdfree') {
    const free = freeOf(reply);
    return free ? bdFreePage(free, t) : null;
  }
  const drills = drillsOf(reply);
  if (!drills) return null;
  if (isEntryKind(kind)) return entryPage(drills.entries, kind, filtersFrom(params), t);
  if (kind === 'avail') return availPage(drills, t);
  if (kind === 'bdpct') {
    const years = drills.months.map((y) => y.year);
    const asked = Number(params.get('year'));
    return bdpctPage(drills, years.includes(asked) ? asked : (years.at(-1) ?? 0), t);
  }
  if (kind === 'daily') return dailyPage(drills, t);
  return perMachinePage(drills, t);
}

/**
 * The rows behind every card and chart on a drill-down (ADR 0060: every card goes somewhere): the tickets the page
 * counts, or for breakdown-free the machines behind the Today card.
 */
function rowsOf(kind: DrillKind, label: string, t: TFunction): Drill {
  const figure = kind === 'bdfree' ? 'dashboard.breakdown-free' : 'dashboard.drills';
  return { figure, label: fill(t('v2m.rows.open'), { figure: label }) };
}

/** The drill-down page for `kind`, or null when the engine sent nothing for it yet. */
export function drillPageOf(
  kind: DrillKind,
  reply: FiguresReply,
  params: URLSearchParams,
  t: TFunction,
): DrillPage | null {
  const page = pageOf(kind, reply, params, t);
  if (!page) return null;
  const drill = rowsOf(kind, page.title, t);
  return {
    ...page,
    kpis: page.kpis.map((k) => ({ ...k, drill })),
    charts: page.charts.map((c) => ({ ...c, drill })),
  };
}
