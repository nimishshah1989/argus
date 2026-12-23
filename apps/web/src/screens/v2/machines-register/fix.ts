import { bareCell } from '../cell-name.js';
import type { FiguresReply } from '@uptimo/shared/analytics';
import {
  fixFirstBreaches,
  type Breach,
  type Peer,
} from '../../../../../../packages/domain/src/analytics/fix-first.js';
import { fill } from '../../../i18n/fill.js';
import type { FixSignal } from '../fix-signals.js';
import { sentence } from '../figures/point.js';
import type { Point } from '../../../ui/v2/points.js';
import type { RegisterPageModel } from './model.js';
import { machineChip, numberIn, type RegisterPage, type Translate } from '../figures/read.js';
import { bag } from '../../analytics/read-value.js';
import { engineTable, type Cell, type TableModel } from '../figures/table.js';
import { tableWords, type CommonWords } from '../figures/words.js';

const NOT_IN_PRODUCTION = ' NOT IN PRODUCTION DATA';
/** The age figure's scatter: one point per machine, its age and its breakdown hours on record. */
const AGE_FIGURE = 'a8-age';
const SCATTER = 'ch-a8-scatter';
/** The machine page figure: one record per machine, whose breakdown hours the engine does emit. */
const PAGE_FIGURE = 'machine-page';
/** The chips a card names, heaviest first. */
const CHIPS = 5;
/** The worst machines the page shows before "Show all" (the S03 wireframe's five rows). */
const TOP = 5;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Breakdown hours per machine code, from what the live engine emits: the `machine-page` figure's record per machine
 * (its breakdown hours on record, CNC production machines only). The `a8-age` figure's scatter (the answer key's
 * shape; the engine's own `a8-age` carries bands only) fills in any machine the records did not measure. Empty when
 * neither is ready: then no machine is measured and no card is drawn, never an all-clear.
 */
export function hoursByMachine(reply: Pick<FiguresReply, 'figures'>): Map<string, number> {
  const ready = (key: string) => reply.figures.find((f) => f.key === key && f.status === 'ready');
  const out = recordHours(ready(PAGE_FIGURE)?.value);
  for (const [code, hours] of scatterHours(ready(AGE_FIGURE)?.value))
    if (!out.has(code)) out.set(code, hours);
  return out;
}

/** The `machine-page` figure's records: each machine's code and its breakdown hours (none for a machine it does not track). */
function recordHours(value: unknown): Map<string, number> {
  const out = new Map<string, number>();
  for (const entry of Object.values(bag(bag(value)?.byMachine) ?? {})) {
    const code = bag(bag(entry)?.machine)?.code;
    const hours = bag(bag(entry)?.breakdowns)?.hours;
    if (typeof code === 'string' && typeof hours === 'number' && Number.isFinite(hours))
      out.set(code, hours);
  }
  return out;
}

/** The answer key's age scatter: one point per machine, its breakdown hours on the y axis. */
function scatterHours(value: unknown): Map<string, number> {
  const out = new Map<string, number>();
  for (const point of scatterOf(value)) {
    if (!isObject(point) || typeof point.id !== 'string') continue;
    const y = Number(point.y);
    if (Number.isFinite(y)) out.set(point.id, y);
  }
  return out;
}

const listOf = (v: unknown, key: string): unknown[] =>
  isObject(v) && Array.isArray(v[key]) ? (v[key] as unknown[]) : [];

/** The scatter's points from the figure's first page, or none. */
function scatterOf(value: unknown): unknown[] {
  const chart = listOf(listOf(value, 'pages')[0], 'charts').find(
    (c) => isObject(c) && c.id === SCATTER,
  );
  return listOf(listOf(chart, 'datasets')[0], 'data');
}

type Machine = { code: string; category: string; cell: string; age: string; hours: number };

/** The register page's machines that the age figure measured, with their category, cell and age as printed. */
function machinesOf(page: RegisterPage, hours: Map<string, number>): Machine[] {
  const list = page.tables.find((table) => table.header.includes('Machine ID'));
  if (!list) return [];
  const at = (label: string) => list.header.indexOf(label);
  const [id, category, cell, age] = ['Machine ID', 'Category', 'Cell', 'Age'].map(at) as [
    number,
    number,
    number,
    number,
  ];
  return list.rows.flatMap((row) => {
    const code = (row[id] ?? '').replace(NOT_IN_PRODUCTION, '');
    const h = hours.get(code);
    return h === undefined
      ? []
      : [
          {
            code,
            category: category < 0 ? '' : (row[category] ?? ''),
            cell: cell < 0 ? '' : (row[cell] ?? ''),
            age: age < 0 ? '' : (row[age] ?? ''),
            hours: h,
          },
        ];
  });
}

const mean = (values: number[]) =>
  values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
const all = { worse: 'high' as const, max: Number.POSITIVE_INFINITY };
const hoursText = (n: number) => n.toFixed(1);

/** What the Fix-first layer of one register page holds: its signals, its worst-first table, and its counts. */
export type RegisterFix = {
  /** The page's layer, absent when the age figure measured fewer than two of its machines. */
  page?: NonNullable<RegisterPageModel['fix']>;
  /** What the verdict adds: how many machines lose twice the fleet's average hours; empty when none or unmeasured. */
  verdict: Point;
};

type Ctx = { c: CommonWords; t: Translate };

function hoursSignal(
  breaches: Breach[],
  machines: Machine[],
  fleet: number,
  t: Translate,
): FixSignal | null {
  const first = breaches[0];
  if (!first) return null;
  const top = breaches.slice(0, CHIPS);
  const byCode = new Map(machines.map((m) => [m.code, m]));
  const values = {
    name: first.name,
    hours: hoursText(first.value),
    total: hoursText(top.reduce((s, b) => s + b.value, 0)),
    k: top.length,
    n: breaches.length,
    measured: machines.length,
    fleet: hoursText(fleet),
    ratio: first.ratio.toFixed(1),
  };
  const say = (part: string) => fill(t(`v2fx.reg.hours.${part}`), values);
  return {
    id: 'machines-hours',
    tag: say('tag'),
    tone: 'loss',
    title: say('title'),
    size: say('size'),
    sizeSub: say('sub'),
    why: say('why'),
    entities: top.map((b) => machineChip(b.name, byCode.get(b.name)?.category)),
    action: { label: say('action'), open: machineChip(first.name) },
    weight: breaches.reduce((s, b) => s + b.weight, 0),
    breach: first.reason,
  };
}

/** The machines past twice the fleet's average age that also lose past twice its average hours, heaviest first. */
function oldSignal(breaches: Breach[], machines: Machine[], t: Translate): FixSignal | null {
  const aged = machines.flatMap((m) => {
    const years = numberIn(m.age);
    return years === null ? [] : [{ m, years }];
  });
  const fleetAge = mean(aged.map((a) => a.years));
  const old = new Set(
    fixFirstBreaches(
      aged.map(({ m, years }): Peer => ({
        id: m.code,
        name: m.code,
        value: years,
        weight: m.hours,
      })),
      fleetAge,
      all,
    ).map((b) => b.id),
  );
  const both = breaches.filter((b) => old.has(b.id));
  const first = both[0];
  const machine = machines.find((m) => m.code === first?.id);
  if (!first || !machine || fleetAge === null) return null;
  const values = {
    name: first.name,
    age: String(numberIn(machine.age) ?? machine.age),
    fleetAge: fleetAge.toFixed(1),
    hours: hoursText(first.value),
    n: both.length,
  };
  const say = (part: string) =>
    fill(
      t(`v2fx.reg.old.${part === 'why' ? `why_${both.length === 1 ? 'one' : 'other'}` : part}`),
      values,
    );
  return {
    id: 'machines-old',
    tag: say('tag'),
    tone: 'risk',
    title: say('title'),
    size: say('size'),
    sizeSub: say('sub'),
    why: say('why'),
    entities: both
      .slice(0, CHIPS)
      .map((b) => machineChip(b.name, machines.find((m) => m.code === b.name)?.category)),
    action: { label: say('action'), open: machineChip(first.name) },
    weight: both.reduce((s, b) => s + b.weight, 0),
    breach: first.reason,
  };
}

/** Every measured machine, most breakdown hours first: the page's one ranked view (S03 layer 3). */
function worstTable(machines: Machine[], { c, t }: Ctx): TableModel {
  const title = t('v2fx.reg.worst');
  const head = {
    machine: t('v2fx.reg.col.machine'),
    category: t('v2fx.reg.col.category'),
    cell: t('v2fx.reg.col.cell'),
    hours: t('v2fx.reg.col.hours'),
    age: t('v2fx.reg.col.age'),
  };
  const rows = [...machines]
    .sort((a, b) => b.hours - a.hours || a.code.localeCompare(b.code))
    .map((m) => [m.code, m.category, m.cell, hoursText(m.hours), m.age]);
  const place = (cell: string): Cell | null =>
    cell === '—' || cell === ''
      ? null
      : {
          text: cell,
          sort: Number(cell) || cell,
          chip: { kind: 'cell', id: cell, label: fill(t('v2m.reg.cell'), { n: bareCell(cell) }) },
        };
  return engineTable(
    { title, header: Object.values(head), rows },
    {
      id: 'worst',
      title,
      words: tableWords(c, title, rows.length),
      chip: {
        [head.machine]: (code, row) => ({
          text: code,
          sort: code,
          chip: machineChip(code, row[head.category]),
        }),
        [head.cell]: place,
      },
    },
  );
}

/**
 * One register page's Fix-first layer (ADR 0072 decisions 1 and 6): a card for the machines that lose at least twice
 * the fleet's average breakdown hours, a card for those of them that are also at least twice the fleet's average age,
 * and the measured machines worst first. A page the age figure did not measure (fewer than two machines) gets nothing:
 * no card and no all-normal line, because nothing was compared.
 */
export function registerFix(page: RegisterPage, hours: Map<string, number>, ctx: Ctx): RegisterFix {
  const machines = machinesOf(page, hours);
  const fleet = mean(machines.map((m) => m.hours));
  if (machines.length < 2 || fleet === null) return { verdict: [] };
  const breaches = fixFirstBreaches(
    machines.map((m): Peer => ({ id: m.code, name: m.code, value: m.hours, weight: m.hours })),
    fleet,
    all,
  );
  const signals = [
    hoursSignal(breaches, machines, fleet, ctx.t),
    oldSignal(breaches, machines, ctx.t),
  ].filter((s): s is FixSignal => s !== null);
  const { t } = ctx;
  const counts = { n: String(breaches.length), measured: String(machines.length) };
  return {
    page: {
      signals,
      worst: worstTable(machines, ctx),
      top: TOP,
      showAll: fill(t('v2fx.reg.showAll'), { n: String(machines.length) }),
      showTop: fill(t('v2fx.reg.showTop'), { n: String(TOP) }),
      title: t('v2fx.reg.fixTitle'),
      sub: fill(t('v2fx.reg.fixSub'), counts),
      allNormal: fill(t('v2fx.reg.allNormal'), counts),
    },
    verdict: breaches.length > 0 ? sentence(t('v2fx.reg.verdict'), counts) : [],
  };
}
