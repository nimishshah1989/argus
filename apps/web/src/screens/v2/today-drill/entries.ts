import type { TFunction } from 'i18next';
import type { PrintedTable } from '../../../ui/v2/domain/printed-table.js';
import type { Entry } from './read.js';
import { machineCell, numCell, pctCell, table, textCell, type DrillPage } from './shape.js';
import { entriesTable, kpisOf, monthOf, MONTHS, sheetFor, trendOf } from './entry-parts.js';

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
