import type { ChartSpec } from '../../../ui/chart/chart-spec.js';
import { readable } from '../../../ui/v2/format.js';
import { cellMoves, displayDay } from '../../analytics/machine-values.js';
import { bag, list, num, text } from '../../analytics/read-value.js';
import { valueOf } from '../dashboard/cards.js';
import { itemsOf } from '../data-checklist/adapter.js';
import { pagesOf, type Figure, type Translate } from '../figures/read.js';
import type { FiguresReply } from '@uptimo/shared/analytics';

/**
 * What a figure carries, as the parts a card can show: its measures, its tables and, for the two figures that are a
 * picture, the chart itself. Nothing is computed here: every number is one the engine printed or sent, and a part the
 * engine did not send is simply absent.
 */
export type Measure = { label: string; value: string; sub: string | null };
export type Grid = { title: string | null; header: string[]; rows: string[][] };
export type Parts = { measures: Measure[]; grids: Grid[]; chart?: ChartSpec };

const DASH = '—';
const shown = (value: unknown, places = 1): string => {
  const found = num(value);
  return found === null ? DASH : readable(Number(found.toFixed(places)));
};

/** The engine's own pages of a figure (`scope.page` picks one by its id; the first otherwise). */
function pageParts(reply: FiguresReply, key: string, page: unknown): Parts | null {
  const pages = pagesOf(reply, key);
  if (!pages) return null;
  const found = pages.find((each) => each.id === page) ?? pages[0]!;
  return {
    measures: found.kpis.map((kpi) => ({ label: kpi.label, value: kpi.value, sub: kpi.sub })),
    // A row may end in the page's own buttons ("Edit", "Move"): a card shows the columns the header names.
    grids: found.tables.map((table) => ({
      title: table.title,
      header: table.header,
      rows: table.rows.map((row) => row.slice(0, table.header.length)),
    })),
  };
}

/** The ids of a figure's pages, for the card's own "which page" choice. */
export function pagesIn(reply: FiguresReply, key: string): { id: string; title: string }[] {
  return (pagesOf(reply, key) ?? []).map((page) => ({ id: page.id, title: page.title }));
}

type Custom = (value: unknown, t: Translate, figure: Figure) => Parts;

const costliest: Custom = (value, t) => ({
  measures: [],
  grids: [
    {
      title: null,
      header: [
        t('dsh.col.problem'),
        t('dsh.col.hours'),
        t('dsh.col.share'),
        t('dsh.col.breakdowns'),
      ],
      rows: list(bag(value)?.rows).flatMap((raw) => {
        const row = bag(raw);
        const problem = text(row?.problem);
        return row && problem
          ? [[problem, shown(row.hours), `${shown(row.share)}%`, shown(row.breakdowns, 0)]]
          : [];
      }),
    },
  ],
});

const checklist: Custom = (value, t) => {
  const items = itemsOf(value);
  return {
    measures: [{ label: t('dsh.m.records'), value: String(items.length), sub: null }],
    grids: [
      { title: null, header: [t('dsh.col.record')], rows: items.map((item) => [item.plain]) },
    ],
  };
};

const moves: Custom = (value, t) => {
  const found = cellMoves(value);
  return {
    measures: [{ label: t('dsh.m.moves'), value: String(found.length), sub: null }],
    grids: [
      {
        title: null,
        header: [t('dsh.col.machine'), t('dsh.col.date'), t('dsh.col.from'), t('dsh.col.to')],
        rows: found.map((move) => [
          move.machineId,
          displayDay(move.date),
          move.fromCell ?? DASH,
          move.toCell ?? DASH,
        ]),
      },
    ],
  };
};

const machines: Custom = (value, t) => ({
  measures: [],
  grids: [
    {
      title: null,
      header: [
        t('dsh.col.machine'),
        t('dsh.col.category'),
        t('dsh.col.hours'),
        t('dsh.col.breakdowns'),
        t('dsh.col.mttr'),
        t('dsh.col.mtbf'),
      ],
      rows: Object.values(bag(bag(value)?.byMachine) ?? {}).flatMap((raw) => {
        const machine = bag(bag(raw)?.machine);
        const counted = bag(bag(raw)?.breakdowns);
        const code = text(machine?.code);
        return machine && counted && code
          ? [
              [
                code,
                text(machine.category) ?? DASH,
                shown(counted.hours),
                shown(counted.count, 0),
                shown(counted.mttr),
                shown(counted.mtbf),
              ],
            ]
          : [];
      }),
    },
  ],
});

const energy: Custom = (value, t) => ({
  measures: [],
  grids: [
    {
      title: null,
      header: [
        t('dsh.col.cell'),
        t('dsh.col.connected'),
        t('dsh.col.running'),
        t('dsh.col.machines'),
      ],
      rows: list(bag(bag(value)?.extra)?.byCell).flatMap((raw) => {
        const cell = bag(raw);
        const key = text(cell?.key);
        return cell && key
          ? [[key, shown(cell.totalKva), shown(cell.runningKva), shown(cell.machines, 0)]]
          : [];
      }),
    },
  ],
});

const compliance: Custom = (value, t) => {
  const pm = bag(bag(value)?.pm) ?? {};
  const pct = num(pm.pct);
  const line = (word: string, key: string) => [t(`dsh.pm.${word}`), shown(pm[key], 0)];
  return {
    measures: [
      {
        label: t('dsh.m.pmOnTime'),
        value: pct === null ? DASH : `${shown(pct)}%`,
        sub: t('dsh.m.pmDue', { n: shown(pm.eligible, 0) }),
      },
    ],
    grids: [
      {
        title: null,
        header: [t('dsh.col.pmState'), t('dsh.col.jobs')],
        rows: [
          line('due', 'eligible'),
          line('onTime', 'onTime'),
          line('early', 'early'),
          line('late', 'late'),
          line('overdue', 'overdue'),
          line('pending', 'pending'),
        ],
      },
    ],
  };
};

const reliability: Custom = (value, t) => ({
  measures: [],
  grids: [
    {
      title: null,
      header: [
        t('dsh.col.machine'),
        t('dsh.col.between'),
        t('dsh.col.failures'),
        t('dsh.col.category'),
      ],
      rows: Object.entries(bag(bag(value)?.machines) ?? {}).flatMap(([code, raw]) => {
        const fit = bag(bag(raw)?.fit);
        return fit && text(fit.status) === 'fitted'
          ? [[code, shown(fit.meanHours, 0), shown(fit.events, 0), text(fit.category) ?? DASH]]
          : [];
      }),
    },
  ],
});

/** One machine's point as the engine placed it; nothing for a point with no place or no name. */
function pointOf(raw: unknown) {
  const point = bag(raw);
  const [x, y] = [num(point?.x), num(point?.y)];
  const label = text(point?.id) ?? text(point?.code);
  if (!point || x === null || y === null || label === null) return [];
  return [{ x, y, r: num(point.r) ?? 6, label, ...optional(text(point.code), num(point.mttr)) }];
}

/** The parts of a point the engine may leave out: left out here too, never written as empty. */
const optional = (code: string | null, mttr: number | null) => ({
  ...(code === null ? {} : { code }),
  ...(mttr === null ? {} : { mttr }),
});

/** The Dashboard's bubble chart: one point a machine, as the engine placed it. */
const bubbles: Custom = (value, t) => {
  const root = bag(value);
  const axes = bag(root?.axes) ?? {};
  const points = list(bag(list(root?.datasets)[0])?.data).flatMap(pointOf);
  return {
    measures: [],
    grids: [],
    chart: {
      kind: 'scatter',
      title: t('wdg.t.figure.dashboard.bubble-chart'),
      machineLabel: t('dsh.col.machine'),
      xLabel: text(axes.x) ?? t('dsh.col.hours'),
      yLabel: text(axes.y) ?? t('dsh.col.breakdowns'),
      mttrLabel: t('dsh.col.mttr'),
      points,
    },
  };
};

/** Machines bought each year, by type: the engine's own series, stacked. */
const expansion: Custom = (value, t) => {
  const root = bag(value);
  const categories = list(root?.labels).map((label) => String(label));
  const series = list(root?.datasets).flatMap((raw) => {
    const set = bag(raw);
    const name = text(set?.label);
    const values = list(set?.data).map((each) => num(each) ?? undefined);
    return name && values.length === categories.length ? [{ name, values }] : [];
  });
  return {
    measures: [],
    grids: [],
    chart: {
      kind: 'bar',
      title: t('wdg.t.figure.dashboard.expansion-timeline'),
      categoryLabel: t('dsh.col.year'),
      valueLabel: t('dsh.col.machines'),
      categories,
      series,
      stacked: true,
      legend: true,
      draw: true,
    },
  };
};

const CUSTOM: Readonly<Record<string, Custom>> = {
  'dashboard.costliest-problems': costliest,
  'dashboard.bubble-chart': bubbles,
  'dashboard.expansion-timeline': expansion,
  'data-checklist': checklist,
  'cell-change-log': moves,
  'machine-page': machines,
  'a5-energy': energy,
  'pm-compliance': compliance,
  reliability,
};

/** A figure that is one number: the Dashboard's own print of it, under the card's name. */
function scalarParts(figure: Figure, t: Translate): Parts | null {
  const printed = valueOf(figure, figure.key.replace(/^dashboard\./, ''), t);
  if (printed.held) return null;
  return {
    measures: [{ label: t(`wdg.t.figure.${figure.key}`), value: printed.value, sub: null }],
    grids: [],
  };
}

/**
 * The parts of one figure in the engine's reply. `absent`: the reply does not carry it (rupees withheld from this
 * login, or a figure the engine no longer has). `notComputed`: the engine could not answer it yet.
 */
export function figureParts(
  reply: FiguresReply,
  key: string,
  page: unknown,
  t: Translate,
): Parts | 'absent' | 'notComputed' {
  const figure = reply.figures.find((each) => each.key === key);
  if (!figure) return 'absent';
  if (figure.status !== 'ready') return 'notComputed';
  const custom = CUSTOM[key];
  if (custom) return custom(figure.value, t, figure);
  // A queue with nothing in it prints nothing (the backlog): no measures and no rows, which a card says in words.
  if (figure.value === null || figure.value === undefined) return { measures: [], grids: [] };
  if (bag(figure.value) && !key.startsWith('dashboard.'))
    return pageParts(reply, key, page) ?? { measures: [], grids: [] };
  return scalarParts(figure, t) ?? 'notComputed';
}
