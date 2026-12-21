import type { TFunction } from 'i18next';
import type { ChartSpec } from '../../../ui/chart/chart-spec.js';
import type { PrintedTable } from '../../../ui/v2/domain/printed-table.js';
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
  type DrillPage,
} from './shape.js';

/**
 * Total breakdowns, Total downtime and NO DT hours (the old tool's `drillEntries`): the same rows the tile counts,
 * narrowed by month, cell, category and code, with the monthly trend, the machines, the groups and every entry.
 */

export type EntryKind = 'bdcount' | 'downtime' | 'nodt';

export interface EntryFilters {
  month: string;
  cell: string;
  category: string;
  code: string;
  /** `date` newest first, `hours` high to low; Total downtime always ranks by hours. */
  sort: 'date' | 'hours' | '';
}

export const NO_FILTERS: EntryFilters = { month: '', cell: '', category: '', code: '', sort: '' };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthOf = (date: string): string => MONTHS[Number(date.slice(5, 7)) - 1] ?? '';

/** The rows each tile counts (computers.ts): counted production breakdowns, every downtime row, counted NO DT rows. */
export function baseOf(entries: readonly Entry[], kind: EntryKind): Entry[] {
  if (kind === 'bdcount') return entries.filter((e) => e.counted && e.production);
  if (kind === 'downtime') return entries.filter((e) => !e.noDowntime);
  return entries.filter((e) => e.counted && e.noDowntime);
}

/** NO DT shows its recorded time; every other drill counts a NO DT row as zero hours. */
export const hoursOf = (kind: EntryKind) => (e: Entry) =>
  kind === 'nodt' || !e.noDowntime ? e.minutes / 60 : 0;

/** What each filter can be set to, from the tile's own rows. */
export function optionsOf(base: readonly Entry[]) {
  const sorted = (values: Iterable<string>) => [...new Set(values)].filter((v) => v !== '').sort();
  return {
    months: MONTHS.filter((m) => base.some((e) => monthOf(e.date) === m)),
    cells: sorted(base.map((e) => e.cell)),
    categories: sorted(base.map((e) => e.category)),
    codes: sorted(base.map((e) => e.code)),
  };
}

export function applyFilters(base: readonly Entry[], f: EntryFilters): Entry[] {
  return base.filter(
    (e) =>
      (f.month === '' || monthOf(e.date) === f.month) &&
      (f.cell === '' || e.cell === f.cell) &&
      (f.category === '' || e.category === f.category) &&
      (f.code === '' || e.code === f.code),
  );
}

type Ranked = { e: Entry; h: number; top: boolean; cum: number };

/** Rows in the drill's order; on Total downtime, the rows that make the first 50% of the hours are marked. */
export function ranked(
  list: readonly Entry[],
  kind: EntryKind,
  sort: EntryFilters['sort'],
): Ranked[] {
  const hrs = hoursOf(kind);
  const by = kind === 'downtime' ? 'hours' : sort || (kind === 'nodt' ? 'hours' : 'date');
  const rows = list.map((e) => ({ e, h: hrs(e), top: false, cum: 0 }));
  rows.sort((a, b) => (by === 'hours' ? b.h - a.h : b.e.date.localeCompare(a.e.date)));
  if (kind !== 'downtime') return rows;
  const total = rows.reduce((s, r) => s + r.h, 0);
  let run = 0;
  for (const r of rows) {
    r.top = total > 0 && r.h > 0 && run < total * 0.5;
    run += r.h;
    r.cum = total > 0 ? run / total : 0;
  }
  return rows;
}

type Group = { key: string; n: number; h: number; top: boolean };

function groupBy(list: readonly Entry[], keys: (e: Entry) => string[], hrs: (e: Entry) => number) {
  const groups = new Map<string, Group>();
  for (const e of list)
    for (const key of keys(e)) {
      if (key === '') continue;
      const g = groups.get(key) ?? { key, n: 0, h: 0, top: false };
      g.n += 1;
      g.h += hrs(e);
      groups.set(key, g);
    }
  return [...groups.values()];
}

/** The machines, worst first; on Total downtime those that make the first half of the hours are marked. */
function machinesOf(list: readonly Entry[], kind: EntryKind, total: number): Group[] {
  const rows = groupBy(list, (e) => [e.machine], hoursOf(kind)).sort((a, b) =>
    kind === 'bdcount' ? b.n - a.n || b.h - a.h : b.h - a.h,
  );
  if (kind !== 'downtime') return rows;
  let run = 0;
  for (const r of rows) {
    r.top = total > 0 && r.h > 0 && run < total * 0.5;
    run += r.h;
  }
  return rows;
}

/** A table's title and the heading of its first column. */
type Head = [title: string, keyLabel: string];

function groupTable(
  [title, keyLabel]: Head,
  rows: readonly Group[],
  total: number,
  t: TFunction,
): PrintedTable {
  return table(
    title,
    [
      [keyLabel, false],
      [t('todayDrill.col.entries'), true],
      [t('todayDrill.col.hours'), true],
      [t('todayDrill.col.shareOfHours'), true],
    ],
    rows.map((r) => [
      textCell(r.key),
      numCell(r.n, 0),
      numCell(r.h),
      total > 0 ? pctCell(r.h / total) : textCell(''),
    ]),
  );
}

function machineTable(kind: EntryKind, rows: readonly Group[], total: number, t: TFunction) {
  const base = groupTable(
    [t(`todayDrill.${kind}.machines`), t('todayDrill.col.machine')],
    rows,
    total,
    t,
  );
  const top = kind === 'downtime';
  return {
    ...base,
    header: [
      ...base.header,
      ...(top ? [{ label: t('todayDrill.col.top50'), numeric: false }] : []),
    ],
    rows: base.rows.map((cells, i) => [
      machineCell(rows[i]!.key),
      ...cells.slice(1),
      ...(top ? [textCell(rows[i]!.top ? t('todayDrill.yes') : '', rows[i]!.top ? 1 : 0)] : []),
    ]),
    ...(top ? { note: t('todayDrill.downtime.machinesNote') } : {}),
  };
}

/** The monthly trend, oldest month first, as the old tool drew it for each kind. */
function trendOf(rows: readonly Ranked[], kind: EntryKind, t: TFunction): ChartSpec {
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

function entriesTable(rows: readonly Ranked[], kind: EntryKind, total: number, t: TFunction) {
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

function kpisOf(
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
      t('todayDrill.hrs', { n: num(total) }),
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
      t('todayDrill.ofN', { n: machines.filter((m) => m.top).length, of: machines.length }),
      t('todayDrill.downtime.kpiMachinesSub'),
    ),
  ];
}

function sheetFor(rows: readonly Ranked[], kind: EntryKind, total: number, t: TFunction) {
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

/** The category, code, person (or team) and month tables of an entry list, each with its share of the hours. */
function groupTables(
  list: readonly Entry[],
  kind: EntryKind,
  total: number,
  t: TFunction,
): PrintedTable[] {
  const hrs = hoursOf(kind);
  const monthRank = (key: string) => MONTHS.indexOf(key);
  return [
    groupTable(
      [t('todayDrill.byCategory'), t('todayDrill.col.category')],
      groupBy(list, (e) => [e.category], hrs).sort((a, b) => b.h - a.h),
      total,
      t,
    ),
    groupTable(
      [t('todayDrill.byCode'), t('todayDrill.col.code')],
      groupBy(list, (e) => [e.code || '—'], hrs).sort((a, b) => b.h - a.h),
      total,
      t,
    ),
    groupTable(
      [
        t(kind === 'bdcount' || kind === 'downtime' ? 'todayDrill.byPerson' : 'todayDrill.byTeam'),
        t('todayDrill.col.person'),
      ],
      groupBy(list, (e) => e.doneBy, hrs).sort((a, b) => b.h - a.h),
      total,
      t,
    ),
    groupTable(
      [t('todayDrill.byMonth'), t('todayDrill.month')],
      groupBy(list, (e) => [monthOf(e.date)], hrs).sort(
        (a, b) => monthRank(a.key) - monthRank(b.key),
      ),
      total,
      t,
    ),
  ];
}

/** One entry drill-down for the rows and the filters chosen. */
export function entryPage(
  entries: readonly Entry[],
  kind: EntryKind,
  f: EntryFilters,
  t: TFunction,
): DrillPage {
  const list = applyFilters(baseOf(entries, kind), f);
  const rows = ranked(list, kind, f.sort);
  const total = rows.reduce((s, r) => s + r.h, 0);
  const machines = machinesOf(list, kind, total);
  const groups = groupTables(list, kind, total, t);
  const machineCard = machineTable(kind, machines, total, t);
  return {
    title: t(`todayDrill.${kind}.title`),
    desc: t(`todayDrill.${kind}.desc`),
    note: t(`todayDrill.${kind}.note`),
    kpis: kpisOf(rows, machines, kind, t),
    charts: [
      {
        spec: trendOf(rows, kind, t),
        sub: t(`todayDrill.${kind}.trendSub`),
        aria: t('todayDrill.trendAria'),
      },
    ],
    tables: [
      ...(kind === 'nodt' ? [] : [machineCard]),
      ...groups,
      ...(kind === 'nodt' ? [machineCard] : []),
      entriesTable(rows, kind, total, t),
    ],
    sheet: sheetFor(rows, kind, total, t),
    file: `today-${kind}`,
  };
}
