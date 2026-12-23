import { bareCell } from '../cell-name.js';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { fill } from '../../../i18n/fill.js';
import type { IconName } from '../../../ui/v2/icons.js';
import { REGISTER_TABS } from '../../analytics/machine-values.js';
import { kpiCard, sentence, verdictOf } from '../figures/point.js';
import {
  machineChip,
  pagesOf,
  sourceLine,
  type RegisterKpi,
  type RegisterPage,
  type Translate,
} from '../figures/read.js';
import { seeMachinesFor } from '../rows-behind/drill.js';
import { engineTable, type Cell, type TableModel } from '../figures/table.js';
import { commonWords, tableWords, type CommonWords } from '../figures/words.js';
import type { MovedModel } from '../dashboard/model.js';
import type { RegisterPageModel, RegistersModel } from './model.js';
import { hoursByMachine, registerFix } from './fix.js';
import {
  hurtByMachine,
  listedCodes,
  plantTotals,
  registerGlance,
  type Hurt,
  type PlantTotals,
} from './glance.js';
import { registerAddress } from '../rows-behind/register-scope.js';
import { byCategorySize, tilesOf, viewWords } from './layout.js';
import { splitAction, type SplitKind } from './split-drill.js';
import { NOT_IN_PRODUCTION, splitKpis, takeawaysOf, yardsticksOf } from './takeaways.js';

const ICONS: IconName[] = ['machines', 'gauge', 'clock'];

type SplitHead = { id: string; title: string; header: string[] };

/** A split card as a row: its name and count, its share of the machines, and the line the engine printed about it. */
function splitTable(kpis: RegisterKpi[], head: SplitHead, c: CommonWords): TableModel {
  const { header, title, id } = head;
  const rows = kpis.map((kpi) => {
    const sub = kpi.sub ?? '';
    const share = /^([\d.]+%)/.exec(sub)?.[1] ?? '';
    return [kpi.label, kpi.value, share, sub.replace(/^[\d.]+% of machines\s*(?:[·.]\s*)?/, '')];
  });
  return drillable(
    engineTable({ title, header, rows }, { id, title, words: tableWords(c, title, rows.length) }),
    id === 'controllers' ? 'controller' : 'make',
  );
}

const TOTAL = /^(plant )?total\b/i;

/** Each row's name opens its drill-down page (Bhaven's review row 31); a total row names no one thing. */
function drillable(table: TableModel, kind: SplitKind): TableModel {
  return {
    ...table,
    rows: table.rows.map(([first, ...rest]) =>
      first && !TOTAL.test(first.text) && first.text.trim() !== ''
        ? [{ ...first, action: splitAction(kind, first.text) }, ...rest]
        : [first!, ...rest],
    ),
  };
}

/** The engine's two lists name a machine by code (in its type's colour) and a cell by number. */
function listTable(
  table: RegisterPage['tables'][number],
  title: string,
  c: CommonWords,
  t: Translate,
): TableModel {
  const idColumn = table.header.includes('DG ID') ? 'DG ID' : 'Machine ID';
  const chipColumn = table.header.includes('Category') ? 'Category' : undefined;
  const machine = (cell: string, row: Record<string, string>): Cell => {
    const code = cell.endsWith(NOT_IN_PRODUCTION) ? cell.slice(0, -NOT_IN_PRODUCTION.length) : cell;
    return {
      text: code,
      sort: code,
      chip: machineChip(code, row.Category),
      ...(code === cell ? {} : { note: cell.slice(code.length).trim() }),
    };
  };
  const place = (cell: string): Cell | null =>
    cell === '—' || cell === ''
      ? null
      : {
          text: cell,
          sort: Number(cell) || cell,
          chip: { kind: 'cell', id: cell, label: fill(t('v2m.reg.cell'), { n: bareCell(cell) }) },
        };
  return engineTable(
    { ...table, rows: byCategorySize(table.rows, table.header) },
    {
      id: 'list',
      title,
      words: tableWords(c, title, table.rows.length),
      chip: { [idColumn]: machine, Cell: place },
      ...(chipColumn ? { chipColumn } : {}),
    },
  );
}

type Ctx = {
  c: CommonWords;
  t: Translate;
  source: string;
  hours: Map<string, number>;
  /** Null when the reply sent no breakdowns by machine: then the page claims nothing about what broke. */
  hurt: Map<string, Hurt> | null;
  plant: PlantTotals;
};

/**
 * Every machine of a register that has at least one breakdown on record is measured: the registers figure's hours, or
 * 0 for one it leaves out. Machines the CNC figures measured keep their hours.
 */
function fillMeasured(hours: Map<string, number>, pages: RegisterPage[], hurt: Map<string, Hurt>) {
  const broke = (codes: Set<string>) => [...codes].some((code) => hurt.has(code));
  const codes = pages
    .map(listedCodes)
    .filter(broke)
    .flatMap((set) => [...set]);
  for (const code of codes) if (!hours.has(code)) hours.set(code, hurt.get(code)?.hours ?? 0);
}

/** "See the N machines" on a page that lists its machines: that register's own rows, never every register's. */
function pageDrill(
  page: RegisterPage,
  t: Translate,
): { drill?: { figure: string; label: string } } {
  const n = listedCodes(page).size;
  return n === 0
    ? {}
    : {
        drill: {
          figure: registerAddress(page.id),
          label: fill(t('elevate.register.see'), { n: String(n) }),
        },
      };
}

const isList = (table: TableModel) => table.id === 'list';

/** The engine's by-category table: its categories open their drill-down pages too (row 31). */
const byCategory = (table: TableModel, first: string | undefined) =>
  first === 'Category' ? drillable(table, 'category') : table;

/** The list of machines (its own view) and everything else (the analytics view): Bhaven's review row 37. */
const viewsOf = (splits: TableModel[], printed: TableModel[]) => ({
  list: printed.filter(isList),
  analytics: [...splits, ...printed.filter((table) => !isList(table))],
});

/** The engine's own tables of a register: its lists, and the rest (the by-category table opens its drill-downs). */
function printedTables(page: RegisterPage, c: CommonWords, t: Translate): TableModel[] {
  return page.tables.map((table, at) => {
    const list = table.header.includes('Machine ID') || table.header.includes('DG ID');
    return list
      ? listTable(table, table.title ?? t('v2m.reg.list'), c, t)
      : byCategory(
          engineTable(
            { ...table, title: table.title ?? '' },
            {
              id: `table-${at}`,
              title: table.title ?? '',
              words: tableWords(c, table.title ?? '', table.rows.length),
            },
          ),
          table.header[0],
        );
  });
}

function pageModel(page: RegisterPage, label: string, ctx: Ctx): RegisterPageModel {
  const { c, t, source } = ctx;
  const { summary, controllers, makes } = splitKpis(page);
  const [first, ...others] = summary;
  const fix = registerFix(page, ctx.hours, { c, t });
  const glance = ctx.hurt ? registerGlance(page, ctx.hurt, ctx.plant, t) : null;
  const verdict = verdictOf(
    [
      ...sentence(t('v2m.reg.headline'), { title: page.title, count: first?.value ?? c.none }),
      ...(glance?.verdict ?? []),
      ...fix.verdict,
    ],
    others.map((kpi) => `${kpi.label}: ${kpi.value}`).join(' · '),
    [t('analytics.guide.machine-lists.body1')],
  );
  const splits = [
    controllers.length > 0
      ? splitTable(
          controllers,
          {
            id: 'controllers',
            title: t('v2m.reg.controllers'),
            header: [t('v2m.reg.controller'), ...splitHead(t)],
          },
          c,
        )
      : null,
    makes.length > 0
      ? splitTable(
          makes,
          { id: 'makes', title: t('v2m.reg.makes'), header: [t('v2m.reg.make'), ...splitHead(t)] },
          c,
        )
      : null,
  ].filter((table): table is TableModel => table !== null);
  const printed = printedTables(page, c, t);
  // Every box on a register counts that register's machines, so each opens that register's machines, never every
  // register's (Nimish, 23 Dec): a link to the same drawer "See the N machines" opens, not a drill of the box's own
  // figure (drill-equals-figure: a box opens no rows its own number does not count).
  const { drill } = pageDrill(page, t);
  const link = drill
    ? {
        href: `?register=${page.id}&drawer=figure:${encodeURIComponent(drill.figure)}`,
        label: drill.label,
      }
    : undefined;
  return {
    id: page.id,
    label,
    verdict,
    kpis: summary.map((kpi, i) => {
      const card = kpiCard(`${page.id}-${i}`, ICONS[i] ?? 'list', kpi, source);
      return link ? { ...card, link } : card;
    }),
    tables: [...splits, ...printed],
    ...viewsOf(splits, printed),
    ...(fix.page ? { fix: fix.page } : {}),
    ...(glance ? { glance } : {}),
    ...(drill ? { drill } : {}),
  };
}

const splitHead = (t: Translate): string[] => [
  t('v2m.reg.count'),
  t('v2m.reg.share'),
  t('v2m.reg.detail'),
];

const drillOf = (reply: FiguresReply, t: Translate) => {
  const drill = seeMachinesFor(reply, 'registers', t);
  return drill ? { drill } : {};
};

/**
 * The registers screen from the engine's `registers` figure; null while the engine has not computed it. `moved` is
 * what moved here from Today (ADR 0078): its plant-wide part is drawn in every register's "All the numbers".
 */
export function registersModel(
  reply: FiguresReply,
  t: Translate,
  moved?: MovedModel,
): RegistersModel | null {
  const found = pagesOf(reply, 'registers');
  if (!found) return null;
  const c = commonWords(t);
  const source = sourceLine(c.source, reply.asOf);
  const label = (id: string) => {
    const tab = REGISTER_TABS.find((candidate) => candidate.id === id);
    return tab ? t(tab.labelKey) : id;
  };
  const yardstick = yardsticksOf(found, t);
  const hurt = hurtByMachine(reply);
  // The registers figure measures every listed machine (one it leaves out had no breakdown): it fills any machine the
  // CNC figures did not measure, so every register ranks its own machines. An older reply measures only what it did.
  const plant = plantTotals(found, hurt ?? new Map());
  const hours = hoursByMachine(reply);
  // A register where nothing broke down gets no Fix-first layer of zeros: its glance says so in one line.
  if (hurt) fillMeasured(hours, found, hurt);
  const labels = Object.fromEntries(found.map((page) => [page.id, label(page.id)]));
  return {
    tiles: tilesOf(found, t, source),
    pages: found.map((page) => {
      const model = pageModel(page, label(page.id), { c, t, source, hours, hurt, plant });
      return {
        ...model,
        kpis: model.kpis.map((kpi) => ({ ...kpi, yardstick: yardstick[kpi.id] })),
      };
    }),
    takeaways: Object.assign({}, ...found.map((page) => takeawaysOf(page, t))),
    ...(moved
      ? {
          plant: {
            fleet: moved.fleet,
            warning: moved.warning,
            charts: moved.charts,
            machines: moved.machines,
          },
        }
      : {}),
    ...drillOf(reply, t),
    source,
    words: {
      tabs: t('analytics.registers.tabs'),
      ...viewWords(found, labels, t),
      why: c.why,
      allNumbers: t('v2fx.reg.allNumbers'),
      plantWide: t('elevate.register.plantWide'),
      plantWideSub: t('elevate.register.plantWideSub'),
    },
  };
}
