import { grouped } from '../grouped.js';
import type { TFunction } from 'i18next';
import { share } from './pages.js';
import type { Drills, Free } from './read.js';
import {
  cellLabel,
  dateCell,
  plantDay,
  kpi,
  machineCell,
  num,
  numCell,
  pct,
  r2,
  sheetOf,
  table,
  textCell,
  type DrillPage,
} from './shape.js';

/** The two drill-downs that list every CNC machine (the old `drillPerMachine` and `drillBdFree`). */

type MachineRow = Drills['perMachine']['rows'][number];

function perMachineTable(rows: readonly MachineRow[], average: number, t: TFunction) {
  return table(
    t('todayDrill.permachine.table'),
    [
      ['#', true],
      [t('todayDrill.col.machine'), false],
      [t('todayDrill.col.model'), false],
      [t('todayDrill.col.category'), false],
      [t('todayDrill.col.cell'), false],
      [t('todayDrill.col.age'), true],
      [t('todayDrill.col.breakdowns'), true],
      [t('todayDrill.col.bdHrs'), true],
      [t('todayDrill.col.mttr'), true],
      [t('todayDrill.col.vsAverage'), true],
    ],
    rows.map((r, i) => [
      numCell(i + 1, 0),
      machineCell(r.machine),
      textCell(r.model),
      textCell(r.category),
      textCell(r.cell),
      r.age === null
        ? textCell('', -1)
        : { text: t('todayDrill.years', { n: r.age }), sort: r.age, chips: [] },
      numCell(r.breakdowns, 0),
      numCell(r.hours),
      r.breakdowns > 0 ? numCell(r.hours / r.breakdowns) : textCell('', -1),
      average > 0
        ? { text: `${num(r.hours / average)}×`, sort: r.hours / average, chips: [] }
        : textCell(''),
    ]),
  );
}

function perMachineSheet(rows: readonly MachineRow[], average: number, t: TFunction) {
  return sheetOf(
    t('todayDrill.permachine.title'),
    [
      '#',
      'Machine',
      'Model',
      'Category',
      'Cell',
      'Age',
      'Breakdowns',
      'BD Hrs',
      'MTTR',
      'vs Average',
    ],
    rows.map((r, i) => [
      i + 1,
      r.machine,
      r.model,
      r.category,
      r.cell,
      r.age ?? '',
      r.breakdowns,
      r2(r.hours),
      r.breakdowns > 0 ? r2(r.hours / r.breakdowns) : '',
      average > 0 ? r2(r.hours / average) : '',
    ]),
  );
}

/** Every CNC machine by downtime hours (the old `drillPerMachine`). */
export function perMachinePage(d: Drills, t: TFunction): DrillPage {
  const { rows, average } = d.perMachine;
  const hours = rows.map((r) => r.hours).sort((a, b) => a - b);
  const mid = hours.length / 2;
  const median =
    hours.length === 0
      ? 0
      : hours.length % 2
        ? hours[Math.floor(mid)]!
        : (hours[mid - 1]! + hours[mid]!) / 2;
  const above = rows.filter((r) => r.hours > average).length;
  const total = rows.reduce((s, r) => s + r.hours, 0);
  return {
    title: t('todayDrill.permachine.title'),
    desc: t('todayDrill.permachine.desc'),
    // The average is every machine's downtime over the CNC machines (the old dashboard's rule), so the sum it
    // divides is average × machines, not the CNC rows' own total, which the note names apart.
    note: t('todayDrill.permachine.note', {
      total: num(Math.round(average * rows.length * 100) / 100, 1),
      n: rows.length,
      avg: num(average),
      cnc: num(Math.round(total * 100) / 100, 1),
    }),
    kpis: [
      kpi(
        'avg',
        t('todayDrill.permachine.kpiAvg'),
        t('todayDrill.hrs', { n: num(average) }),
        t('todayDrill.permachine.kpiAvgSub', { n: rows.length }),
      ),
      kpi(
        'median',
        t('todayDrill.permachine.kpiMedian'),
        t('todayDrill.hrs', { n: num(median) }),
        t('todayDrill.permachine.kpiMedianSub'),
      ),
      kpi(
        'above',
        t('todayDrill.permachine.kpiAbove'),
        num(above, 0),
        t('todayDrill.ofFleet', { pct: pct(share(above, rows.length)) }),
      ),
      kpi(
        'zero',
        t('todayDrill.permachine.kpiZero'),
        num(rows.filter((r) => r.breakdowns === 0).length, 0),
        t('todayDrill.permachine.kpiZeroSub'),
      ),
    ],
    charts: [],
    tables: [perMachineTable(rows, average, t)],
    sheet: perMachineSheet(rows, average, t),
    file: 'today-bd-per-machine',
  };
}

type FreeRow = Free['rows'][number];

const status = (clean: boolean, t: TFunction) =>
  t(clean ? 'todayDrill.bdfree.clean' : 'todayDrill.bdfree.broke');

function bdFreeTable(rows: readonly FreeRow[], t: TFunction) {
  return table(
    t('todayDrill.bdfree.table'),
    [
      ['#', true],
      [t('todayDrill.col.machine'), false],
      [t('todayDrill.col.category'), false],
      [t('todayDrill.col.cell'), false],
      [t('todayDrill.col.lastBreakdown'), false],
      [t('todayDrill.col.daysSince'), true],
      [t('todayDrill.col.onRecord'), true],
      [t('todayDrill.col.status'), false],
    ],
    rows.map((r, i) => [
      numCell(i + 1, 0),
      machineCell(r.machine),
      textCell(r.category),
      textCell(cellLabel(r.cell, t)),
      r.last === null ? textCell('', '') : dateCell(r.last),
      r.since === null
        ? textCell(t('todayDrill.bdfree.none'), Number.MAX_SAFE_INTEGER)
        : numCell(r.since, 0),
      numCell(r.breakdowns, 0),
      textCell(status(r.clean, t)),
    ]),
  );
}

function bdFreeSheet(rows: readonly FreeRow[], t: TFunction) {
  return sheetOf(
    t('todayDrill.bdfree.title'),
    [
      '#',
      'Machine',
      'Category',
      'Cell',
      'Last breakdown',
      'Days since',
      'Breakdowns on record',
      'Status',
    ],
    rows.map((r, i) => [
      i + 1,
      r.machine,
      r.category,
      cellLabel(r.cell, t),
      r.last ?? '',
      r.since ?? 'none on record',
      r.breakdowns,
      status(r.clean, t),
    ]),
  );
}

/** Every CNC machine by days since its last breakdown (the old `drillBdFree`). */
export function bdFreePage(f: Free, t: TFunction): DrillPage {
  const rows = f.rows;
  const clean = f.rows.filter((r) => r.clean).length;
  const longest = f.rows[0];
  return {
    title: t('todayDrill.bdfree.title'),
    desc: t('todayDrill.bdfree.desc', { n: f.gap }),
    note: t('todayDrill.bdfree.note', { n: f.gap }),
    kpis: [
      kpi(
        'clean',
        t('todayDrill.bdfree.kpiClean'),
        t('todayDrill.ofN', { n: grouped(clean), of: grouped(f.rows.length) }),
        t('todayDrill.ofFleet', { pct: pct(share(clean, f.rows.length)) }),
      ),
      kpi(
        'broke',
        t('todayDrill.bdfree.kpiBroke', { n: f.gap }),
        num(f.rows.length - clean, 0),
        t('todayDrill.bdfree.kpiBrokeSub'),
      ),
      kpi(
        'record',
        t('todayDrill.bdfree.kpiRecord'),
        t('todayDrill.ofN', { n: grouped(f.record), of: grouped(f.inService) }),
        plantDay(f.recordDay),
      ),
      kpi(
        'longest',
        t('todayDrill.bdfree.kpiLongest'),
        longest
          ? longest.since === null
            ? t('todayDrill.bdfree.none')
            : t('todayDrill.days', { n: longest.since })
          : '—',
        longest?.machine ?? '',
      ),
    ],
    charts: [],
    tables: [bdFreeTable(rows, t)],
    sheet: bdFreeSheet(rows, t),
    file: 'today-breakdown-free',
  };
}
