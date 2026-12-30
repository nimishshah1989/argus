import { grouped } from '../grouped.js';
import type { TFunction } from 'i18next';
import type { Drills } from './read.js';
import {
  cellLabel,
  dateCell,
  plantDay,
  kpi,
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
 * The drill-downs that are not a list of entries, ported from the old tool's `drillAvail`, `drillBdPct`,
 * `drillDaily`, `drillPerMachine` and `drillBdFree`: the same tables, charts and figures, in the kit's look.
 */

type Cell = Drills['split']['cells'][number];
export const share = (part: number, whole: number) => (whole > 0 ? part / whole : 0);
const availability = (c: Omit<Cell, 'cell'>) =>
  1 - share(c.bdHours, c.available) - share(c.pmHours, c.available);
/**
 * A cell with no production machine has no available hours: its share is a dash, not 0%. Its downtime still shows,
 * because the Today cards count every machine's downtime but only the production machines' hours.
 */
const shareCell = (part: number, c: Omit<Cell, 'cell'>) =>
  c.available > 0 ? pctCell(part / c.available) : textCell('—', -1);
const shareText = (part: number, c: Omit<Cell, 'cell'>) =>
  c.available > 0 ? pct(part / c.available) : '';
/** Lowest availability first; cells with no available hours last. */
const rank = (c: Cell) => (c.available > 0 ? availability(c) : 2);

/** The plant's availability as the Fleet availability card reads it: plant events come off too. */
const plantAvailability = (p: Drills['split']['plant']) =>
  availability(p) - share(p.eventHours, p.available);

function availTable(rows: readonly Cell[], t: TFunction) {
  return table(
    t('todayDrill.avail.table'),
    [
      [t('todayDrill.col.rank'), true],
      [t('todayDrill.col.cell'), false],
      [t('todayDrill.col.machines'), true],
      [t('todayDrill.col.availableHrs'), true],
      [t('todayDrill.col.bdHrs'), true],
      [t('todayDrill.col.pmHrs'), true],
      [t('todayDrill.col.bdPct'), true],
      [t('todayDrill.col.pmPct'), true],
      [t('todayDrill.col.availability'), true],
    ],
    rows.map((c, i) => [
      numCell(i + 1, 0),
      textCell(cellLabel(c.cell, t)),
      numCell(c.machines, 0),
      numCell(c.available, 0),
      numCell(c.bdHours, 1),
      numCell(c.pmHours, 1),
      shareCell(c.bdHours, c),
      shareCell(c.pmHours, c),
      c.available > 0 ? pctCell(availability(c)) : textCell('—', 2),
    ]),
  );
}

function availSheet(rows: readonly Cell[], t: TFunction) {
  return sheetOf(
    t('todayDrill.avail.title'),
    ['Cell', 'Machines', 'Available Hrs', 'BD Hrs', 'PM Hrs', 'BD %', 'PM %', 'Availability'],
    rows.map((c) => [
      cellLabel(c.cell, t),
      c.machines,
      Math.round(c.available),
      r2(c.bdHours),
      r2(c.pmHours),
      shareText(c.bdHours, c),
      shareText(c.pmHours, c),
      c.available > 0 ? pct(availability(c)) : '',
    ]),
  );
}

/** Fleet availability by cell, lowest first (the old `drillAvail`). */
export function availPage(d: Drills, t: TFunction): DrillPage {
  const { plant } = d.split;
  const rows = [...d.split.cells].sort((a, b) => rank(a) - rank(b));
  const rated = rows.filter((c) => c.available > 0);
  const low = rated[0];
  const high = rated.at(-1);
  const plantAv = plantAvailability(plant);
  const name = (c: Cell | undefined) => (c ? cellLabel(c.cell, t) : '—');
  return {
    title: t('todayDrill.avail.title'),
    desc: t('todayDrill.avail.desc'),
    note: t('todayDrill.avail.note', {
      perMachine: num(share(plant.available, plant.machines), 0),
      bd: pct(share(plant.bdHours, plant.available)),
      pm: pct(share(plant.pmHours, plant.available)),
      ev: pct(share(plant.eventHours, plant.available)),
      av: pct(plantAv),
    }),
    kpis: [
      kpi('plant', t('todayDrill.avail.kpiPlant'), pct(plantAv), t('todayDrill.avail.kpiPlantSub')),
      kpi(
        'low',
        t('todayDrill.avail.kpiLow'),
        name(low),
        low ? t('todayDrill.available', { pct: pct(availability(low)) }) : '',
      ),
      kpi(
        'high',
        t('todayDrill.avail.kpiHigh'),
        name(high),
        high ? t('todayDrill.available', { pct: pct(availability(high)) }) : '',
      ),
    ],
    charts: [],
    tables: [availTable(rows, t)],
    sheet: availSheet(rows, t),
    file: 'today-availability',
  };
}

type Month = Drills['months'][number]['months'][number];
const pctOf = (v: number | null) => (v === null ? undefined : r2(v * 100));

function bdpctChart(
  months: readonly Month[],
  year: number,
  t: TFunction,
): DrillPage['charts'][number] {
  return {
    spec: {
      kind: 'line',
      title: t('todayDrill.bdpct.chart', { year }),
      categoryLabel: t('todayDrill.month'),
      categories: months.map((m) => m.month),
      valueLabel: t('todayDrill.bdpct.axis'),
      series: [
        {
          name: t('todayDrill.col.bdPct'),
          meaning: 'loss',
          values: months.map((m) => pctOf(m.bd)),
        },
        {
          name: t('todayDrill.col.pmPct'),
          meaning: 'planned',
          values: months.map((m) => pctOf(m.pm)),
        },
      ],
      legend: true,
    },
    sub: t('todayDrill.bdpct.chartSub'),
    aria: t('todayDrill.trendAria'),
  };
}

function bdpctTable(rows: readonly Cell[], t: TFunction) {
  return table(
    t('todayDrill.bdpct.table'),
    [
      [t('todayDrill.col.cell'), false],
      [t('todayDrill.col.machines'), true],
      [t('todayDrill.col.bdHrs'), true],
      [t('todayDrill.col.bdPct'), true],
      [t('todayDrill.col.pmHrs'), true],
      [t('todayDrill.col.pmPct'), true],
      [t('todayDrill.col.bdPmPct'), true],
    ],
    rows.map((c) => [
      textCell(cellLabel(c.cell, t)),
      numCell(c.machines, 0),
      numCell(c.bdHours, 1),
      shareCell(c.bdHours, c),
      numCell(c.pmHours, 1),
      shareCell(c.pmHours, c),
      shareCell(c.bdHours + c.pmHours, c),
    ]),
  );
}

function bdpctSheet(rows: readonly Cell[], t: TFunction) {
  return sheetOf(
    t('todayDrill.bdpct.title'),
    ['Cell', 'Machines', 'BD Hrs', 'BD %', 'PM Hrs', 'PM %', 'BD + PM %'],
    rows.map((c) => [
      cellLabel(c.cell, t),
      c.machines,
      r2(c.bdHours),
      shareText(c.bdHours, c),
      r2(c.pmHours),
      shareText(c.pmHours, c),
      shareText(c.bdHours + c.pmHours, c),
    ]),
  );
}

/** Plant BD %: each month of the year chosen, and by cell for the whole span (the old `drillBdPct`). */
export function bdpctPage(d: Drills, year: number, t: TFunction): DrillPage {
  const { plant } = d.split;
  const rows = [...d.split.cells].sort(
    (a, b) => share(b.bdHours, b.available) - share(a.bdHours, a.available),
  );
  const months = d.months.find((y) => y.year === year)?.months ?? [];
  return {
    title: t('todayDrill.bdpct.title'),
    desc: t('todayDrill.bdpct.desc'),
    note: t('todayDrill.bdpct.note', {
      bdHours: num(plant.bdHours, 1),
      available: num(plant.available, 0),
      bd: pct(share(plant.bdHours, plant.available)),
    }),
    kpis: [
      kpi(
        'bd',
        t('todayDrill.bdpct.kpiBd'),
        pct(share(plant.bdHours, plant.available)),
        t('todayDrill.bdpct.kpiBdSub', { n: num(plant.bdHours, 1) }),
      ),
      kpi(
        'pm',
        t('todayDrill.bdpct.kpiPm'),
        pct(share(plant.pmHours, plant.available)),
        t('todayDrill.bdpct.kpiPmSub', { n: num(plant.pmHours, 1) }),
      ),
    ],
    charts: [bdpctChart(months, year, t)],
    tables: [bdpctTable(rows, t)],
    sheet: bdpctSheet(rows, t),
    file: 'today-bd-percent',
  };
}

const WEEK_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The Monday that starts a day's week, as a plant date. */
function mondayOf(iso: string): string {
  const day = new Date(`${iso}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

type Day = Drills['days'][number];

function dayTable(title: string, days: readonly Day[], t: TFunction) {
  return table(
    title,
    [
      [t('todayDrill.col.date'), false],
      [t('todayDrill.col.day'), false],
      [t('todayDrill.col.breakdowns'), true],
      [t('todayDrill.col.hours'), true],
    ],
    days.map((d) => [
      dateCell(d.date),
      textCell(d.weekday),
      numCell(d.breakdowns, 0),
      numCell(d.hours),
    ]),
  );
}

/** Breakdowns and downtime hours per week, weeks starting Monday. */
function weekChart(days: readonly Day[], t: TFunction): DrillPage['charts'][number] {
  const weeks = new Map<string, { n: number; h: number }>();
  for (const x of days) {
    const w = weeks.get(mondayOf(x.date)) ?? { n: 0, h: 0 };
    w.n += x.breakdowns;
    w.h += x.hours;
    weeks.set(mondayOf(x.date), w);
  }
  const weekKeys = [...weeks.keys()].sort();
  return {
    spec: {
      kind: 'mixed',
      title: t('todayDrill.daily.chart'),
      categoryLabel: t('todayDrill.week'),
      categories: weekKeys.map((k) => `${k.slice(8, 10)} ${MONTHS[Number(k.slice(5, 7)) - 1]}`),
      bars: [
        {
          name: t('todayDrill.col.breakdowns'),
          meaning: 'neutral',
          values: weekKeys.map((k) => weeks.get(k)!.n),
        },
      ],
      line: {
        name: t('todayDrill.bdcount.hoursSeries'),
        meaning: 'loss',
        values: weekKeys.map((k) => r2(weeks.get(k)!.h)),
      },
      legend: true,
    },
    sub: t('todayDrill.daily.chartSub'),
    aria: t('todayDrill.trendAria'),
  };
}

/** Each weekday's breakdowns and hours, and its average over the days of that weekday in the record. */
function weekdayTable(days: readonly Day[], t: TFunction) {
  const weekdays = WEEK_ORDER.map((name) => {
    const own = days.filter((x) => x.weekday === name);
    return {
      name,
      days: own.length,
      n: own.reduce((s, x) => s + x.breakdowns, 0),
      h: own.reduce((s, x) => s + x.hours, 0),
    };
  });
  return table(
    t('todayDrill.daily.weekdays'),
    [
      [t('todayDrill.col.weekday'), false],
      [t('todayDrill.col.daysInRecord'), true],
      [t('todayDrill.col.breakdowns'), true],
      [t('todayDrill.daily.kpiPerDay'), true],
      [t('todayDrill.col.hours'), true],
      [t('todayDrill.daily.kpiHoursPerDay'), true],
    ],
    weekdays.map((w) => [
      textCell(t(`todayDrill.weekday.${w.name}`), WEEK_ORDER.indexOf(w.name)),
      numCell(w.days, 0),
      numCell(w.n, 0),
      numCell(share(w.n, w.days)),
      numCell(w.h, 1),
      numCell(share(w.h, w.days)),
    ]),
  );
}

const topDays = (days: readonly Day[], order: (a: Day, b: Day) => number) =>
  [...days].sort(order).slice(0, 10);

/** How breakdowns spread over weeks and weekdays (the old `drillDaily`; both daily-average tiles open it). */
export function dailyPage(d: Drills, t: TFunction): DrillPage {
  const days = d.days;
  const n = days.length;
  const count = days.reduce((s, x) => s + x.breakdowns, 0);
  const hours = days.reduce((s, x) => s + x.hours, 0);
  const busiest = topDays(days, (a, b) => b.breakdowns - a.breakdowns || b.hours - a.hours);
  const worst = topDays(days, (a, b) => b.hours - a.hours);
  return {
    title: t('todayDrill.daily.title'),
    desc: t('todayDrill.daily.desc'),
    note: t('todayDrill.daily.note', {
      from: plantDay(days[0]?.date ?? ''),
      to: plantDay(days.at(-1)?.date ?? ''),
      days: grouped(n),
      count: grouped(count),
      perDay: num(share(count, n)),
      hours: num(hours, 1),
      hoursPerDay: num(share(hours, n)),
    }),
    kpis: [
      kpi(
        'perDay',
        t('todayDrill.daily.kpiPerDay'),
        num(share(count, n)),
        t('todayDrill.daily.kpiPerDaySub', { n }),
      ),
      kpi(
        'hoursPerDay',
        t('todayDrill.daily.kpiHoursPerDay'),
        num(share(hours, n)),
        t('todayDrill.daily.kpiHoursPerDaySub'),
      ),
      kpi(
        'busiest',
        t('todayDrill.daily.kpiBusiest'),
        t('todayDrill.daily.kpiBusiestValue', { n: busiest[0]?.breakdowns ?? 0 }),
        plantDay(busiest[0]?.date ?? ''),
      ),
      kpi(
        'none',
        t('todayDrill.daily.kpiNone'),
        num(days.filter((x) => x.breakdowns === 0).length, 0),
        t('todayDrill.daily.kpiNoneSub'),
      ),
    ],
    charts: [weekChart(days, t)],
    tables: [
      weekdayTable(days, t),
      dayTable(t('todayDrill.daily.busiest'), busiest, t),
      dayTable(t('todayDrill.daily.worst'), worst, t),
    ],
    sheet: sheetOf(
      t('todayDrill.daily.title'),
      ['Date', 'Weekday', 'Breakdowns', 'Downtime Hrs'],
      days.map((x) => [x.date, x.weekday, x.breakdowns, r2(x.hours)]),
    ),
    file: 'today-daily',
  };
}
