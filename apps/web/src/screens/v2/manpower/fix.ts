import {
  fixFirstBreaches,
  type Breach,
  type Peer,
} from '../../../../../../packages/domain/src/analytics/fix-first.js';
import type { ChartSpec } from '../../../ui/chart/chart-spec.js';
import type { PrintedTable } from '../../../ui/v2/domain/printed-table.js';
import type { PillTone } from '../../../ui/v2/key-pill.js';
import { fill } from '../../../i18n/fill.js';
import type { FixSignal } from '../fix-signals.js';
import { numberIn } from '../figures/read.js';
import { personChip } from '../printed-page/printed.js';

type Say = (key: string) => string;

/** The Manpower table's columns this layer reads: name, type (team or vendor), breakdowns done, hours done, average fix time, hours supporting. */
const COL = { name: 0, type: 1, done: 2, hours: 3, mttr: 4, supported: 6 } as const;
/** The chips a card names, heaviest first. */
const CHIPS = 5;

type Person = { name: string; cells: string[] };

const isTotal = (name: string) => /^plant total/i.test(name);
const rowsOf = (table: PrintedTable | undefined): Person[] =>
  (table?.rows ?? [])
    .map((row) => ({ name: row[0]?.text ?? '', cells: row.map((cell) => cell.text) }))
    .filter((person) => person.name !== '' && !isTotal(person.name));
/** A vendor's row (the Manpower table's type column says "Vendor"): a contract team, never one of the people. */
const isVendor = (row: Person) => /^vendor$/i.test((row.cells[COL.type] ?? '').trim());
const peopleOf = (table: PrintedTable | undefined): Person[] =>
  rowsOf(table).filter((row) => !isVendor(row));
/** The names of the vendor teams in the Manpower table, so other tables (PM jobs) leave them out too. */
const vendorsOf = (table: PrintedTable | undefined): Set<string> =>
  new Set(
    rowsOf(table)
      .filter(isVendor)
      .map((row) => row.name),
  );
const read = (person: Person, column: number) => numberIn(person.cells[column] ?? '');
const sum = (people: Person[], column: number) =>
  people.reduce((total, person) => total + (read(person, column) ?? 0), 0);

/** A measure the page compares people on: its value per person, what it weighs in hours, and the team figure. */
type Measure = {
  id: 'load' | 'slow' | 'support';
  tone: PillTone;
  value: (person: Person) => number | null;
  weight: (person: Person) => number;
  plant: number | null;
  column: number;
  /** How the team figure prints. */
  print: (n: number) => string;
};

/**
 * The page's own plant figures (its KPI cards: Total Breakdowns, Total BD Hours, Team Members Tracked), which the team
 * figure is read from first; a missing card falls back to the table's own sum or count.
 */
export type TeamTotals = {
  breakdowns: number | null;
  hours: number | null;
  tracked: number | null;
};

function measuresOf(people: Person[], totals: TeamTotals, vendors: Person[] = []): Measure[] {
  // The page's own count and total take in the vendor teams ("incl. vendors"); a person's share is held against people.
  const n = (totals.tracked || people.length + vendors.length) - vendors.length;
  // The page's totals take in the vendors too; without them the rows are summed, vendors included, and then taken out.
  const everyone = [...people, ...vendors];
  const [done, hours, supported] = [
    (totals.breakdowns ?? sum(everyone, COL.done)) - sum(vendors, COL.done),
    (totals.hours ?? sum(everyone, COL.hours)) - sum(vendors, COL.hours),
    sum(people, COL.supported),
  ];
  const hoursDone = (person: Person) => read(person, COL.hours) ?? 0;
  return [
    {
      id: 'slow',
      tone: 'loss',
      value: (person) => read(person, COL.mttr),
      weight: hoursDone,
      plant: done > 0 ? hours / done : null,
      column: COL.mttr,
      print: (v) => v.toFixed(2),
    },
    {
      id: 'load',
      tone: 'risk',
      value: (person) => read(person, COL.done),
      weight: hoursDone,
      plant: n > 0 ? done / n : null,
      column: COL.done,
      print: (v) => v.toFixed(1),
    },
    {
      id: 'support',
      tone: 'risk',
      value: (person) => read(person, COL.supported),
      weight: (person) => read(person, COL.supported) ?? 0,
      plant: n > 0 ? supported / n : null,
      column: COL.supported,
      print: (v) => v.toFixed(1),
    },
  ];
}

/** Every person past twice the team figure on one measure, heaviest first (ADR 0072 decision 6: peers; no target). */
function breachesOf(people: Person[], measure: Measure): Breach[] {
  const peers: Peer[] = people.map((person) => ({
    id: person.name,
    name: person.name,
    value: measure.value(person),
    weight: measure.weight(person),
  }));
  return fixFirstBreaches(peers, measure.plant, { worse: 'high', max: Number.POSITIVE_INFINITY });
}

function signalOf(
  measure: Measure,
  breaches: Breach[],
  people: Person[],
  t: Say,
): FixSignal | null {
  const first = breaches[0];
  if (!first || measure.plant === null) return null;
  const shown = people.find((person) => person.name === first.name)?.cells[measure.column] ?? '';
  const values = {
    name: first.name,
    value: shown,
    plant: measure.print(measure.plant),
    n: breaches.length,
    total: people.length,
    ratio: first.ratio.toFixed(1),
  };
  const say = (part: string) => fill(t(`v2fx.mp.${measure.id}.${part}`), values);
  return {
    id: `team-${measure.id}`,
    tag: say('tag'),
    tone: measure.tone,
    title: say('title'),
    size: say('size'),
    sizeSub: say('sub'),
    why: say('why'),
    entities: breaches.slice(0, CHIPS).map((b) => personChip(b.name)),
    action: { label: say('action'), open: personChip(first.name) },
    weight: breaches.reduce((total, b) => total + b.weight, 0),
    breach: first.reason,
  };
}

/** One switch of the explore chart: a measure, its bars worst first, the people past twice the team lit. */
export type ExploreMeasure = {
  key: string;
  label: string;
  spec: ChartSpec;
  sub: string;
  aria: string;
};
export type TeamExplore = { label: string; measures: ExploreMeasure[] };

/**
 * `breached`: how many people stand past twice the team on any measure, of `people`. `verdict`: what the S10 verdict
 * says of the same breaches: `k` people at twice the team's breakdowns a person, who did `count` breakdowns between them,
 * and `m` people at twice the team's repair time; `vendors`: the vendor teams the page counts beside its people.
 */
export type TeamFix = {
  signals: FixSignal[];
  explore: TeamExplore | null;
  breached: number;
  people: number;
  verdict: { k: number; count: number; m: number; vendors: number };
};

/** Bars of one measure, largest first, the first `lit` in the accent and the rest grey (the kit's ranked bars). */
function exploreOf(
  key: string,
  rows: { name: string; value: number }[],
  lit: number,
  t: Say,
): ExploreMeasure {
  const ranked = [...rows].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  const label = t(`v2fx.mp.measure.${key}`);
  const values = { measure: label, n: ranked.length, lit };
  return {
    key,
    label,
    spec: {
      kind: 'bar',
      title: label,
      categoryLabel: t('v2fx.mp.person'),
      categories: ranked.map((row) => row.name),
      series: [{ name: label, values: ranked.map((row) => row.value) }],
      horizontal: true,
      highlight: lit,
    },
    sub: fill(t('v2fx.mp.chartSub'), values),
    aria: fill(t(`v2fx.mp.chartAria_${lit === 1 ? 'one' : 'other'}`), values),
  };
}

/** A person's total in the PM jobs table (its last column), from the printed text. */
function pmRows(table: PrintedTable | undefined): { name: string; value: number }[] {
  return peopleOf(table).flatMap((person) => {
    const value = numberIn(person.cells[person.cells.length - 1] ?? '');
    return value === null ? [] : [{ name: person.name, value }];
  });
}

/**
 * Team's Fix-first layer and its one chart, from the tables the page already prints (the Manpower table and the PM
 * jobs half of the PM matrix): a card for each way people stand past twice the team figure (slow repairs, breakdowns
 * resting on few hands, support hours the "Done by" count misses), and a bar chart that switches between those
 * measures and PM jobs. No table, no layer.
 */
export function teamFix(
  people: PrintedTable | undefined,
  pmJobs: PrintedTable | undefined,
  totals: TeamTotals,
  t: Say,
): TeamFix {
  const rows = peopleOf(people);
  if (rows.length < 2)
    return {
      signals: [],
      explore: null,
      breached: 0,
      people: rows.length,
      verdict: { k: 0, count: 0, m: 0, vendors: vendorsOf(people).size },
    };
  const vendors = vendorsOf(people);
  const measures = measuresOf(
    rows,
    totals,
    rowsOf(people).filter((row) => vendors.has(row.name)),
  );
  const found = measures.map((measure) => ({ measure, breaches: breachesOf(rows, measure) }));
  const signals = found
    .map(({ measure, breaches }) => signalOf(measure, breaches, rows, t))
    .filter((signal): signal is FixSignal => signal !== null);
  const lit = (id: Measure['id']) => found.find((f) => f.measure.id === id)?.breaches.length ?? 0;
  const of = (column: number) =>
    rows.flatMap((person) => {
      const value = read(person, column);
      return value === null ? [] : [{ name: person.name, value }];
    });
  const pm = pmRows(pmJobs).filter((row) => !vendors.has(row.name));
  const explore: TeamExplore = {
    label: t('v2fx.mp.measures'),
    measures: [
      exploreOf('done', of(COL.done), lit('load'), t),
      exploreOf('supported', of(COL.supported), lit('support'), t),
      exploreOf('mttr', of(COL.mttr), lit('slow'), t),
      ...(pm.length > 0 ? [exploreOf('pm', pm, 0, t)] : []),
    ],
  };
  const breached = new Set(found.flatMap(({ breaches }) => breaches.map((b) => b.name))).size;
  const load = new Set(found.find((f) => f.measure.id === 'load')?.breaches.map((b) => b.name));
  const verdict = {
    k: load.size,
    count: sum(
      rows.filter((person) => load.has(person.name)),
      COL.done,
    ),
    m: lit('slow'),
    vendors: vendors.size,
  };
  return { signals, explore, breached, people: rows.length, verdict };
}
