import type { Sheet } from '@uptimo/shared/xlsx';
import type { Translate } from '../figures/read.js';
import type { MachineDrillRow } from '../rows-behind/live.js';
import {
  MACHINE_KINDS,
  machineKind,
  segmentKey,
  type MachineKind,
} from '../../../ui/v2/segment.js';

/**
 * The factory map (Bhaven's review row 38): the company, its locations, each location's cells and each cell's
 * machines, read from every machine's Location and Cell fields, with only the registers the reader picked. Pure: the
 * live page hands in the machines; the page draws and the download writes this same tree.
 */
export type MapCell = { name: string; machines: MachineDrillRow[] };
export type MapLocation = { name: string; cells: MapCell[]; count: number };
export type FactoryMap = { locations: MapLocation[]; count: number };
export type MapSegment = { name: string; count: number };

/** The old register's order of its pages; any other register follows by name. */
const ORDER = ['cnc', 'conventional', 'process', 'utility', 'utilities', 'dg', 'robot', 'robots'];
/** Shown when the record leaves a field empty: named so, never guessed. */
export const NOT_RECORDED = '—';

const text = (raw: string | null | undefined) => (raw ?? '').trim().replace(/\s+/g, ' ');
const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
const rank = (name: string) => {
  const at = ORDER.indexOf(name.toLowerCase());
  return at < 0 ? ORDER.length : at;
};

export const segmentOf = (m: MachineDrillRow) => text(m.segment) || NOT_RECORDED;
export const locationOf = (m: MachineDrillRow) => text(m.location) || NOT_RECORDED;
export const cellOf = (m: MachineDrillRow) => text(m.cell) || NOT_RECORDED;

/** The registers on the map, in the register's own order, each with its machine count: the show and hide toggles. */
export function mapSegments(machines: readonly MachineDrillRow[]): MapSegment[] {
  const counts = new Map<string, number>();
  for (const m of machines) counts.set(segmentOf(m), (counts.get(segmentOf(m)) ?? 0) + 1);
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => rank(a.name) - rank(b.name) || natural(a.name, b.name));
}

/** Group by a reading, in natural order, a missing value last. */
function groupBy<T>(list: readonly T[], by: (item: T) => string): [string, T[]][] {
  const out = new Map<string, T[]>();
  for (const item of list) out.set(by(item), [...(out.get(by(item)) ?? []), item]);
  return [...out.entries()].sort(
    ([a], [b]) => Number(a === NOT_RECORDED) - Number(b === NOT_RECORDED) || natural(a, b),
  );
}

/** The tree of the machines on the shown registers: locations, then cells, then machines by ID. */
export function factoryMap(
  machines: readonly MachineDrillRow[],
  shown: ReadonlySet<string>,
): FactoryMap {
  const kept = machines
    .filter((m) => shown.has(segmentOf(m)))
    .sort((a, b) => natural(a.code, b.code));
  const locations = groupBy(kept, locationOf).map(([name, list]) => ({
    name,
    count: list.length,
    cells: groupBy(list, cellOf).map(([cell, inCell]) => ({ name: cell, machines: inCell })),
  }));
  return { locations, count: kept.length };
}

/**
 * A cell's machines in words (Bhaven's review row 38, 22 Dec): "N machines", then each register's count when the
 * cell holds more than one register (CNC with Process or Conventional), in the register's own order.
 */
export function cellCounts(cell: MapCell): MapSegment[] {
  return mapSegments(cell.machines);
}

/** A machine's kind (ADR 0150): the same icon and colour it wears on every chip. */
export const kindOfMachine = (m: MachineDrillRow): MachineKind =>
  machineKind({ category: m.category, seg: segmentKey(m.segment), code: m.code });

export type KindCount = { kind: MachineKind; count: number };
export type RegisterKinds = { name: string; count: number; kinds: KindCount[] };

/** How many machines of each kind, in the kinds' fixed order: a cell's or a location's mix. */
export function kindMix(machines: readonly MachineDrillRow[]): KindCount[] {
  const counts = new Map<MachineKind, number>();
  for (const m of machines) counts.set(kindOfMachine(m), (counts.get(kindOfMachine(m)) ?? 0) + 1);
  return MACHINE_KINDS.filter((kind) => counts.has(kind)).map((kind) => ({
    kind,
    count: counts.get(kind)!,
  }));
}

/** The colour key: each register in the register's order, with the kinds of its machines and their counts. */
export function mapKinds(machines: readonly MachineDrillRow[]): RegisterKinds[] {
  return mapSegments(machines).map((segment) => ({
    ...segment,
    kinds: kindMix(machines.filter((m) => segmentOf(m) === segment.name)),
  }));
}

/** The machines of the kinds shown, and only those with a breakdown open when `downOnly`. */
export function keptMachines(
  machines: readonly MachineDrillRow[],
  hidden: readonly MachineKind[],
  down: ReadonlySet<string> | null,
): MachineDrillRow[] {
  return machines.filter(
    (m) => !hidden.includes(kindOfMachine(m)) && (down === null || down.has(m.id)),
  );
}

const cellText = (raw: string | null | undefined) => text(raw);
const numberOr = (n: number | null) => (n === null ? '' : n);

/**
 * The map as one sheet in hierarchy order (location, cell, machine), with the register's fields for each machine:
 * what the reader sees, with the same registers shown.
 */
export function mapSheet(map: FactoryMap, t: Translate, company: string): Sheet {
  const w = (k: string) => t(`review.map.col.${k}`);
  const head = [
    w('company'),
    w('location'),
    w('cell'),
    w('machine'),
    w('register'),
    w('category'),
    w('make'),
    w('model'),
    w('serial'),
    w('year'),
    w('controller'),
    w('power'),
  ];
  const rows = map.locations.flatMap((location) =>
    location.cells.flatMap((cell) =>
      cell.machines.map((m) => [
        company,
        location.name,
        cell.name,
        m.code,
        segmentOf(m),
        cellText(m.category),
        cellText(m.make),
        cellText(m.model),
        cellText(m.serial),
        numberOr(m.year),
        cellText(m.controller),
        numberOr(m.powerKw),
      ]),
    ),
  );
  return { name: t('review.map.title'), rows: [head, ...rows] };
}
