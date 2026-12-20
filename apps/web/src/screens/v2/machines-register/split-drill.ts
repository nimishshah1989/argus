import type { FiguresReply } from '@uptimo/shared/analytics';
import { machineAge } from '@uptimo/domain/machine-facts';
import { controllerInfo, makeName } from '@uptimo/domain/machine-splits';
import { bag } from '../../analytics/read-value.js';
import { machineChip, type RegisterKpi, type Translate } from '../figures/read.js';
import type { Cell, TableModel } from '../figures/table.js';
import { tableWords, type CommonWords } from '../figures/words.js';
import type { MachineDrillRow } from '../rows-behind/live.js';

/**
 * The register's controller, make and category drill-downs (Bhaven's review row 31), copied from the old platform's
 * own: a brand, make or category row opens a page of its machines by series (or model, or make), by control unit, and
 * every machine with the controller and model as entered. Pure: the live page hands in the machines and breakdowns.
 */
export type SplitKind = 'controller' | 'make' | 'category';

export const SPLIT_PARAM = 'split';
export const KEY_PARAM = 'key';
const KINDS: readonly SplitKind[] = ['controller', 'make', 'category'];
const ACTION = 'split:';
const NOT_RECORDED = 'Not recorded';
const PAGE_FIGURE = 'machine-page';

/** The button id a split row carries, and back: `split:make:Hi-Life`. */
export const splitAction = (kind: SplitKind, key: string): string => `${ACTION}${kind}:${key}`;
export function parseSplitAction(id: string): { kind: SplitKind; key: string } | null {
  if (!id.startsWith(ACTION)) return null;
  const rest = id.slice(ACTION.length);
  const at = rest.indexOf(':');
  const kind = rest.slice(0, at) as SplitKind;
  return at > 0 && KINDS.includes(kind) ? { kind, key: rest.slice(at + 1) } : null;
}
export const asSplitKind = (raw: string | null): SplitKind | null =>
  KINDS.includes(raw as SplitKind) ? (raw as SplitKind) : null;

const label = (raw: string | null | undefined) => (raw ?? '').trim().replace(/\s+/g, ' ');
const orNone = (raw: string | null | undefined) => label(raw) || NOT_RECORDED;
const categoryOf = (m: MachineDrillRow) => orNone(m.category);
const brandOf = (m: MachineDrillRow) => controllerInfo(m).brand;

/** Which split value a machine falls under: the same reading the register's split tables use. */
export function splitOf(kind: SplitKind, machine: MachineDrillRow): string {
  if (kind === 'controller') return brandOf(machine);
  if (kind === 'make') return makeName(machine);
  return categoryOf(machine);
}

export type Broke = { count: number; hours: number };

/** Each machine's breakdowns and hours from the `machine-page` figure, by code; a machine it does not track has none. */
export function breakdownsByMachine(reply: Pick<FiguresReply, 'figures'>): Map<string, Broke> {
  const out = new Map<string, Broke>();
  const figure = reply.figures.find((f) => f.key === PAGE_FIGURE && f.status === 'ready');
  for (const entry of Object.values(bag(bag(figure?.value)?.byMachine) ?? {})) {
    const read = brokeOf(entry);
    if (read) out.set(read.code, read.broke);
  }
  return out;
}

function brokeOf(entry: unknown): { code: string; broke: Broke } | null {
  const code = bag(bag(entry)?.machine)?.code;
  const broke = bag(bag(entry)?.breakdowns);
  const count = broke?.count;
  const hours = broke?.hours;
  return typeof code === 'string' && typeof count === 'number' && typeof hours === 'number'
    ? { code, broke: { count, hours } }
    : null;
}

type Ctx = { t: Translate; c: CommonWords; asOf: string; broke: Map<string, Broke> };

const ageOf = (m: MachineDrillRow, asOf: string) =>
  // machineAge reads only the purchase date and the year, which the drill row carries as the register does.
  machineAge(m as unknown as Parameters<typeof machineAge>[0], asOf);

const oneDecimal = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const text = (value: string): Cell => ({ text: value, sort: value });
const num = (n: number, shown = String(n)): Cell => ({ text: shown, sort: n });
const DASH = '—';

function avgAge(list: readonly MachineDrillRow[], asOf: string): Cell {
  const ages = list.map((m) => ageOf(m, asOf)).filter((a): a is number => a !== null);
  if (ages.length === 0) return { text: DASH, sort: -1 };
  const avg = ages.reduce((s, a) => s + a, 0) / ages.length;
  return num(avg, oneDecimal(avg));
}

const chipsOf = (list: readonly MachineDrillRow[]): Cell => ({
  text: list.map((m) => m.code).join(' '),
  sort: list.length,
  chips: list.map((m) => machineChip(m.code, label(m.category) || undefined)),
  join: ' ',
});

function brokeCells(list: readonly MachineDrillRow[], broke: Map<string, Broke>): Cell[] {
  const sum = list.reduce(
    (acc, m) => {
      const b = broke.get(m.code);
      return { count: acc.count + (b?.count ?? 0), hours: acc.hours + (b?.hours ?? 0) };
    },
    { count: 0, hours: 0 },
  );
  return [num(sum.count), num(sum.hours, oneDecimal(sum.hours))];
}

/** Machines grouped by a reading, biggest group first, then by name. */
function groups(list: readonly MachineDrillRow[], by: (m: MachineDrillRow) => string) {
  const out = new Map<string, MachineDrillRow[]>();
  for (const m of list) out.set(by(m), [...(out.get(by(m)) ?? []), m]);
  return [...out.entries()].sort(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b));
}

const distinct = (list: readonly MachineDrillRow[], by: (m: MachineDrillRow) => string) =>
  new Set(list.map(by)).size;

/**
 * A drill table: `cols` names its columns by their word under `review.drill.`, a trailing `#` marking a number
 * ("machines#").
 */
function table(
  spec: { id: string; title: string; cols: string },
  rows: Cell[][],
  ctx: Ctx,
): TableModel {
  const title = ctx.t(`review.drill.${spec.title}`);
  return {
    id: spec.id,
    title,
    header: spec.cols.split(' ').map((col) => ({
      label: ctx.t(`review.drill.${col.replace('#', '')}`),
      numeric: col.endsWith('#'),
    })),
    rows,
    chips: [],
    words: tableWords(ctx.c, title, rows.length),
  };
}

const seriesOf = (m: MachineDrillRow) => controllerInfo(m).series;
const unitOf = (m: MachineDrillRow) => controllerInfo(m).unit;
const modelOf = (m: MachineDrillRow) => orNone(m.model);
const inProduction = (m: MachineDrillRow, t: Translate) =>
  t(m.excludedFromProduction ? 'review.drill.no' : 'review.drill.yes');

/** The old tool's controller drill: by series, by control unit part number, and every machine as entered. */
function controllerTables(list: readonly MachineDrillRow[], ctx: Ctx): TableModel[] {
  const { t, asOf, broke } = ctx;
  const bySeries = groups(list, seriesOf).map(([series, ms]) => [
    text(series),
    num(ms.length),
    avgAge(ms, asOf),
    num(distinct(ms, unitOf)),
    ...brokeCells(ms, broke),
    chipsOf(ms),
  ]);
  const byUnit = groups(list, unitOf).map(([unit, ms]) => [
    text(unit),
    num(ms.length),
    text([...new Set(ms.map(seriesOf))].join(', ')),
    chipsOf(ms),
  ]);
  const machines = list.map((m) => [
    { ...text(m.code), chip: machineChip(m.code, label(m.category) || undefined) },
    text(categoryOf(m)),
    text(seriesOf(m)),
    text(unitOf(m)),
    text(label(m.controller) || DASH),
    text(label(m.controllerModel) || DASH),
    ageCell(m, asOf),
    text(inProduction(m, t)),
  ]);
  return [
    table(
      {
        id: 'series',
        title: 'bySeries',
        cols: 'series machines# avgAge# units# breakdowns# bdHours# machineIds',
      },
      bySeries,
      ctx,
    ),
    table({ id: 'units', title: 'byUnit', cols: 'unit machines# series machineIds' }, byUnit, ctx),
    table(
      {
        id: 'machines',
        title: 'machineList',
        cols: 'machine category series unit controllerEntered modelEntered age# inProduction',
      },
      machines,
      ctx,
    ),
  ];
}

function ageCell(m: MachineDrillRow, asOf: string): Cell {
  const age = ageOf(m, asOf);
  return age === null ? { text: DASH, sort: -1 } : num(age, oneDecimal(age));
}

/** The controllers on a make's or a category's machines: series, how many, which. */
function controllersTable(list: readonly MachineDrillRow[], ctx: Ctx): TableModel | null {
  const known = list.filter((m) => brandOf(m) !== NOT_RECORDED);
  if (known.length === 0) return null;
  const rows = groups(known, seriesOf).map(([series, ms]) => [
    text(series),
    text(brandOf(ms[0]!)),
    num(ms.length),
    chipsOf(ms),
  ]);
  return table(
    { id: 'controllers', title: 'controllersOn', cols: 'series brand machines# machineIds' },
    rows,
    ctx,
  );
}

/** The old tool's make drill: by model, the controllers on them, every machine. */
function makeTables(list: readonly MachineDrillRow[], ctx: Ctx): TableModel[] {
  const { asOf, broke } = ctx;
  const byModel = groups(list, modelOf).map(([model, ms]) => [
    text(model),
    text([...new Set(ms.map(categoryOf))].join(', ')),
    num(ms.length),
    avgAge(ms, asOf),
    text([...new Set(ms.map(seriesOf))].filter((s) => s !== NOT_RECORDED).join(', ') || DASH),
    ...brokeCells(ms, broke),
    chipsOf(ms),
  ]);
  return [
    table(
      {
        id: 'models',
        title: 'byModel',
        cols: 'model category machines# avgAge# controllers breakdowns# bdHours# machineIds',
      },
      byModel,
      ctx,
    ),
    ...[controllersTable(list, ctx)].filter((x): x is TableModel => x !== null),
    machinesTable(list, ctx, ['category', categoryOf]),
  ];
}

/** A category's drill, the same pattern: by make, the controllers on them, every machine. */
function categoryTables(list: readonly MachineDrillRow[], ctx: Ctx): TableModel[] {
  const { asOf, broke } = ctx;
  const byMake = groups(list, makeName).map(([make, ms]) => [
    text(make),
    num(ms.length),
    avgAge(ms, asOf),
    text([...new Set(ms.map(modelOf))].join(', ')),
    ...brokeCells(ms, broke),
    chipsOf(ms),
  ]);
  return [
    table(
      {
        id: 'makes',
        title: 'byMake',
        cols: 'make machines# avgAge# models breakdowns# bdHours# machineIds',
      },
      byMake,
      ctx,
    ),
    ...[controllersTable(list, ctx)].filter((x): x is TableModel => x !== null),
    machinesTable(list, ctx, ['make', makeName]),
  ];
}

/** Every machine of a make or a category: the old export's columns. */
function machinesTable(
  list: readonly MachineDrillRow[],
  ctx: Ctx,
  [headKey, read]: [string, (m: MachineDrillRow) => string],
): TableModel {
  const { t, asOf } = ctx;
  const rows = list.map((m) => [
    { ...text(m.code), chip: machineChip(m.code, label(m.category) || undefined) },
    text(read(m)),
    text(modelOf(m)),
    text(seriesOf(m)),
    text(unitOf(m)),
    ageCell(m, asOf),
    text(inProduction(m, t)),
  ]);
  return table(
    {
      id: 'machines',
      title: 'machineList',
      cols: `machine ${headKey} model series unit age# inProduction`,
    },
    rows,
    ctx,
  );
}

export type SplitDrillModel = {
  title: string;
  kpis: RegisterKpi[];
  tables: TableModel[];
};

/** One drill-down page, or null when the register has no machine under that value. */
export function splitDrill(
  pick: { kind: SplitKind; key: string },
  machines: readonly MachineDrillRow[],
  ctx: Ctx,
): SplitDrillModel | null {
  const list = machines
    .filter((m) => splitOf(pick.kind, m) === pick.key)
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  if (list.length === 0) return null;
  const { t, asOf } = ctx;
  const w = (k: string) => t(`review.drill.${k}`);
  const second: Record<SplitKind, [string, number]> = {
    controller: [w('series'), distinct(list, seriesOf)],
    make: [w('models'), distinct(list, modelOf)],
    category: [w('makes'), distinct(list, makeName)],
  };
  const [secondLabel, secondCount] = second[pick.kind];
  const age = avgAge(list, asOf);
  const tables =
    pick.kind === 'controller'
      ? controllerTables(list, ctx)
      : pick.kind === 'make'
        ? makeTables(list, ctx)
        : categoryTables(list, ctx);
  return {
    title: t(`review.drill.title.${pick.kind}`, { name: pick.key }),
    kpis: [
      { label: w('machines'), value: String(list.length), sub: null },
      { label: secondLabel, value: String(secondCount), sub: null },
      {
        label: w('avgAge'),
        value: age.text === DASH ? DASH : t('review.drill.years', { n: age.text }),
        sub: null,
      },
    ],
    tables,
  };
}
