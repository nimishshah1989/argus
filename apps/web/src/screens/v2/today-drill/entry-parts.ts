import { grouped } from '../grouped.js';
import type { TFunction } from 'i18next';
import type { ChartSpec } from '../../../ui/chart/chart-spec.js';
import type { Entry } from './read.js';
import {
  cellLabel,
  dateCell,
  kpi,
  machineCell,
  num,
  numCell,
  pct,
  pctCell,
  r2,
  sheetOf,
  table,
  textCell,
} from './shape.js';
import type { EntryKind } from './entries.js';

export const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
export const monthOf = (date: string): string => MONTHS[Number(date.slice(5, 7)) - 1] ?? '';

type Ranked = { e: Entry; h: number; top: boolean; cum: number };
type Group = { key: string; n: number; h: number; top: boolean };

/** The monthly trend, oldest month first, as the old tool drew it for each kind. */
export function trendOf(rows: readonly Ranked[], kind: EntryKind, t: TFunction): ChartSpec {
  const months = new Map<string, { n: number; h: number; top: number }>();
  for (const r of rows) {
    const key = r.e.date.slice(0, 7);
    const m = months.get(key) ?? { n: 0, h: 0, top: 0 };
    m.n += 1;
    m.h += r.h;
    if (r.top) m.top += r.h;
    months.set(key, m);
  }
  const keys = [...months.keys()].sort();
  const at = (k: string) => months.get(k)!;
  const categories = keys.map((k) => `${monthOf(`${k}-01`)} ${k.slice(2, 4)}`);
  const count = { name: t(`todayDrill.${kind}.countSeries`), values: keys.map((k) => at(k).n) };
  const hours = keys.map((k) => r2(at(k).h));
  const bars =
    kind === 'bdcount'
      ? [{ ...count, meaning: 'neutral' as const }]
      : kind === 'downtime'
        ? [
            {
              name: t('todayDrill.downtime.topSeries'),
              meaning: 'loss' as const,
              values: keys.map((k) => r2(at(k).top)),
            },
            {
              name: t('todayDrill.downtime.otherSeries'),
              meaning: 'neutral' as const,
              values: keys.map((k) => r2(at(k).h - at(k).top)),
            },
          ]
        : [{ name: t('todayDrill.nodt.hoursSeries'), meaning: 'neutral' as const, values: hours }];
  const line =
    kind === 'bdcount'
      ? { name: t('todayDrill.bdcount.hoursSeries'), meaning: 'loss' as const, values: hours }
      : count;
  return {
    kind: 'mixed',
    title: t('todayDrill.trend'),
    categoryLabel: t('todayDrill.month'),
    categories,
    bars,
    line,
    legend: true,
  };
}

export function entriesTable(
  rows: readonly Ranked[],
  kind: EntryKind,
  total: number,
  t: TFunction,
) {
  const top = kind === 'downtime';
  const header: [string, boolean][] = [
    ['#', true],
    [t('todayDrill.col.date'), false],
    [t('todayDrill.col.machine'), false],
    [t('todayDrill.col.category'), false],
    [t('todayDrill.col.cell'), false],
    [t('todayDrill.col.shift'), false],
    [t('todayDrill.col.problem'), false],
    [t('todayDrill.col.code'), false],
    [t('todayDrill.col.doneBy'), false],
    [t('todayDrill.col.down'), true],
    ...(top
      ? ([
          [t('todayDrill.col.shareOfTotal'), true],
          [t('todayDrill.col.cumulative'), true],
          [t('todayDrill.col.top50'), false],
        ] as [string, boolean][])
      : []),
  ];
  const cells = rows.map((r, i) => [
    numCell(i + 1, 0),
    dateCell(r.e.date),
    machineCell(r.e.machine),
    textCell(r.e.category),
    textCell(cellLabel(r.e.cell, t)),
    textCell(r.e.shift),
    textCell(r.e.problem),
    textCell(r.e.code),
    textCell(r.e.doneBy.join(', ')),
    numCell(r.h),
    ...(top
      ? [
          total > 0 ? pctCell(r.h / total) : textCell(''),
          pctCell(r.cum),
          textCell(r.top ? t('todayDrill.yes') : '', r.top ? 1 : 0),
        ]
      : []),
  ]);
  return table(t(`todayDrill.${kind}.rowsTitle`), header, cells);
}

export function kpisOf(
  rows: readonly Ranked[],
  machines: readonly Group[],
  kind: EntryKind,
  t: TFunction,
) {
  const total = rows.reduce((s, r) => s + r.h, 0);
  const n = rows.length;
  const topRows = rows.filter((r) => r.top);
  const base = [
    kpi('entries', t(`todayDrill.${kind}.kpiCount`), num(n, 0), t('todayDrill.afterFilters')),
    kpi(
      'hours',
      t(`todayDrill.${kind}.kpiHours`),
      // Summed in hundredths first, so 6,651.75 prints 6,651.8 as Today does (a float sum lands at 6,651.7499…).
      t('todayDrill.hrs', { n: num(Math.round(total * 100) / 100, 1) }),
      t(`todayDrill.${kind}.kpiHoursSub`),
    ),
    kpi(
      'machines',
      t('todayDrill.kpi.machines'),
      num(machines.length, 0),
      t('todayDrill.kpi.machinesSub'),
    ),
    kpi(
      'avg',
      t('todayDrill.kpi.avg'),
      t('todayDrill.hrs', { n: num(n > 0 ? total / n : 0) }),
      t('todayDrill.kpi.avgSub'),
    ),
  ];
  if (kind !== 'downtime') return base;
  const topHours = topRows.reduce((s, r) => s + r.h, 0);
  return [
    ...base,
    kpi(
      'top',
      t('todayDrill.downtime.kpiTop'),
      t('todayDrill.downtime.kpiTopValue', { n: topRows.length }),
      t('todayDrill.downtime.kpiTopSub', {
        share: pct(n > 0 ? topRows.length / n : 0),
        hours: num(topHours, 1),
      }),
    ),
    kpi(
      'topMachines',
      t('todayDrill.downtime.kpiMachines'),
      t('todayDrill.ofN', {
        n: grouped(machines.filter((m) => m.top).length),
        of: grouped(machines.length),
      }),
      t('todayDrill.downtime.kpiMachinesSub'),
    ),
  ];
}

export function sheetFor(rows: readonly Ranked[], kind: EntryKind, total: number, t: TFunction) {
  const top = kind === 'downtime';
  const header = [
    '#',
    'Date',
    'Machine',
    'Model',
    'Category',
    'Cell',
    'Shift',
    'Problem',
    'Code',
    'Done By',
    'Down (Hrs)',
    ...(top ? ['% of Total', 'Cumulative %', 'Top 50%'] : []),
  ];
  const body = rows.map((r, i) => [
    i + 1,
    r.e.date,
    r.e.machine,
    r.e.model,
    r.e.category,
    r.e.cell,
    r.e.shift,
    r.e.problem,
    r.e.code,
    r.e.doneBy.join(', '),
    r2(r.h),
    ...(top
      ? [total > 0 ? `${r2((r.h / total) * 100)}%` : '', `${r2(r.cum * 100)}%`, r.top ? 'Yes' : '']
      : []),
  ]);
  return sheetOf(t(`todayDrill.${kind}.title`), header, body);
}
