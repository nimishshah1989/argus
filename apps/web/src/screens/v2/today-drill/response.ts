import { grouped } from '../grouped.js';
import type { TFunction } from 'i18next';
import type { ResponseRepairEntry, ResponseRepairReply, ResponseRepairRow } from '@uptimo/shared';
import type { PrintedCell } from '../../../ui/v2/domain/printed-table.js';
import {
  dateCell,
  dmy,
  plantDay,
  kpi,
  machineCell,
  num,
  numCell,
  r2,
  sheetOf,
  table,
  textCell,
  type DrillPage,
} from './shape.js';
import type { TimeKind } from './time-read.js';

/**
 * The drill-downs of Today's average response and hands-on repair time (Bhaven's review row 19, 21 Dec): the old tool
 * had none, so each card opens one full page with the time split by machine, month, who led the work and shift, and
 * every timed breakdown below, with one Excel. Built from the server's response-repair reply; pure.
 */

const avgOf = (row: ResponseRepairRow, kind: TimeKind): number | null =>
  kind === 'response' ? row.avgResponseMin : row.avgRepairMin;
const timeOf = (entry: ResponseRepairEntry, kind: TimeKind): number | null =>
  kind === 'response' ? entry.responseMin : entry.repairMin;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (key: string): string =>
  `${MONTHS[Number(key.slice(5, 7)) - 1] ?? key} ${key.slice(0, 4)}`;

const minutesCell = (value: number | null): PrintedCell =>
  value === null ? textCell('', -1) : numCell(value, 1);

/** The slowest of the rows with at least `least` breakdowns timed, by average. */
function slowest(rows: readonly ResponseRepairRow[], kind: TimeKind, least: number) {
  return rows
    .filter((row) => row.tickets >= least && avgOf(row, kind) !== null)
    .sort((a, b) => (avgOf(b, kind) ?? 0) - (avgOf(a, kind) ?? 0))[0];
}

/** One split as a table: its key, breakdowns, then both averages with the page's own first. */
type Split = {
  title: string;
  keyLabel: string;
  rows: readonly ResponseRepairRow[];
  keyCell: (key: string) => PrintedCell;
};

function splitTable(split: Split, kind: TimeKind, t: TFunction) {
  const other: TimeKind = kind === 'response' ? 'repair' : 'response';
  return table(
    split.title,
    [
      [split.keyLabel, false],
      [t('todayDrill.col.breakdowns'), true],
      [t(`todayDrill.time.avg.${kind}`), true],
      [t(`todayDrill.time.avg.${other}`), true],
    ],
    split.rows.map((row) => [
      split.keyCell(row.key),
      numCell(row.tickets, 0),
      minutesCell(avgOf(row, kind)),
      minutesCell(avgOf(row, other)),
    ]),
  );
}

function monthChart(reply: ResponseRepairReply, kind: TimeKind, t: TFunction) {
  return {
    spec: {
      kind: 'mixed' as const,
      title: t(`todayDrill.time.chart.${kind}`),
      categoryLabel: t('todayDrill.month'),
      categories: reply.byMonth.map((row) => monthLabel(row.key)),
      bars: [
        {
          name: t(`todayDrill.time.avg.${kind}`),
          meaning: 'loss' as const,
          values: reply.byMonth.map((row) => avgOf(row, kind) ?? 0),
        },
      ],
      line: {
        name: t('todayDrill.col.breakdowns'),
        meaning: 'neutral' as const,
        values: reply.byMonth.map((row) => row.tickets),
      },
      legend: true,
    },
    sub: t('todayDrill.time.chartSub'),
    aria: t('todayDrill.trendAria'),
  };
}

function entryTable(entries: readonly ResponseRepairEntry[], kind: TimeKind, t: TFunction) {
  return table(
    t('todayDrill.time.entries'),
    [
      [t('todayDrill.time.col.ticket'), false],
      [t('todayDrill.col.date'), false],
      [t('todayDrill.col.machine'), false],
      [t('todayDrill.time.col.shift'), false],
      [t('todayDrill.time.col.person'), false],
      [t(`todayDrill.time.min.${kind}`), true],
      [t(`todayDrill.time.min.${kind === 'response' ? 'repair' : 'response'}`), true],
    ],
    entries.map((e) => [
      textCell(e.ref),
      dateCell(e.date),
      machineCell(e.machine),
      textCell(e.shift),
      textCell(e.person),
      minutesCell(timeOf(e, kind)),
      minutesCell(timeOf(e, kind === 'response' ? 'repair' : 'response')),
    ]),
  );
}

function kpis(reply: ResponseRepairReply, kind: TimeKind, t: TFunction) {
  const average = kind === 'response' ? reply.avgResponseMin : reply.avgRepairMin;
  const timed = kind === 'response' ? reply.responseTickets : reply.repairTickets;
  const machine = slowest(reply.byMachine, kind, 3);
  const month = slowest(reply.byMonth, kind, 1);
  const none = t('todayDrill.time.none');
  return [
    kpi(
      'avg',
      t(`todayDrill.time.avg.${kind}`),
      average === null ? none : `${num(average, 1)} min`,
      t('todayDrill.time.avgSub'),
    ),
    kpi(
      'timed',
      t('todayDrill.time.timed'),
      num(timed, 0),
      t('todayDrill.time.timedSub', { n: grouped(reply.tickets) }),
    ),
    kpi(
      'machine',
      t('todayDrill.time.slowMachine'),
      machine?.key ?? none,
      machine ? `${num(avgOf(machine, kind) ?? 0, 1)} min` : t('todayDrill.time.slowMachineSub'),
    ),
    kpi(
      'month',
      t('todayDrill.time.slowMonth'),
      month ? monthLabel(month.key) : none,
      month ? `${num(avgOf(month, kind) ?? 0, 1)} min` : '',
    ),
  ];
}

/** Slowest first by the page's own average; rows without one go last. */
const slowFirst = (rows: readonly ResponseRepairRow[] | undefined, kind: TimeKind) =>
  [...(rows ?? [])].sort((a, b) => (avgOf(b, kind) ?? -1) - (avgOf(a, kind) ?? -1));

/** The four splits: machine and person slowest first, month and shift in order. */
function splits(reply: ResponseRepairReply, kind: TimeKind, t: TFunction): Split[] {
  const nobody = t('todayDrill.time.nobody');
  const noShift = t('todayDrill.time.noShift');
  return [
    {
      title: t('todayDrill.time.byMachine'),
      keyLabel: t('todayDrill.col.machine'),
      rows: slowFirst(reply.byMachine, kind),
      keyCell: machineCell,
    },
    {
      title: t('todayDrill.time.byMonth'),
      keyLabel: t('todayDrill.month'),
      rows: reply.byMonth,
      keyCell: (k) => textCell(monthLabel(k), k),
    },
    {
      title: t('todayDrill.time.byPerson'),
      keyLabel: t('todayDrill.time.col.person'),
      rows: slowFirst(reply.byPerson, kind),
      keyCell: (k) => textCell(k === '' ? nobody : k),
    },
    {
      title: t('todayDrill.time.byShift'),
      keyLabel: t('todayDrill.time.col.shift'),
      rows: reply.byShift ?? [],
      keyCell: (k) => textCell(k === '' ? noShift : t('todayDrill.time.shift', { shift: k }), k),
    },
  ];
}

/** Every timed breakdown as the Excel's sheet, the old tool's "Data". */
function entrySheet(entries: readonly ResponseRepairEntry[], title: string) {
  const minutesOf = (value: number | null) => (value === null ? '' : r2(value));
  return sheetOf(
    title,
    ['Ticket', 'Date', 'Machine ID', 'Shift', 'Led by', 'Response (min)', 'Hands-on repair (min)'],
    entries.map((e) => [
      e.ref,
      dmy(e.date),
      e.machine,
      e.shift,
      e.person,
      minutesOf(e.responseMin),
      minutesOf(e.repairMin),
    ]),
  );
}

/** The drill-down page of one of the two cards. */
export function timePage(reply: ResponseRepairReply, kind: TimeKind, t: TFunction): DrillPage {
  const entries = reply.entries ?? [];
  const title = t(`todayDrill.time.title.${kind}`);
  return {
    title,
    desc: t(`todayDrill.time.desc.${kind}`),
    note: t('todayDrill.time.note', {
      scope: reply.segments.join(', '),
      from: plantDay(reply.from),
      to: plantDay(reply.to),
      n: grouped(reply.tickets),
    }),
    kpis: kpis(reply, kind, t),
    charts: reply.byMonth.length > 0 ? [monthChart(reply, kind, t)] : [],
    tables: [
      ...splits(reply, kind, t).map((s) => splitTable(s, kind, t)),
      entryTable(entries, kind, t),
    ],
    sheet: entrySheet(entries, title),
    file: `today-${kind}-time`,
  };
}
