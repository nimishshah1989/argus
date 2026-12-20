// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { reviewEn } from '@uptimo/shared/i18n/review.en';
import {
  breakdownsByMachine,
  parseSplitAction,
  splitAction,
  splitDrill,
  splitOf,
} from './split-drill.js';
import type { MachineDrillRow } from '../rows-behind/live.js';

const words = reviewEn as Record<string, string>;
const t = (key: string, values?: Record<string, string | number>) =>
  (words[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values?.[k] ?? ''));
const c = {
  why: '',
  all: 'All',
  search: 'Search {n}',
  showing: '',
  noResults: '',
  open: '',
  source: '',
  none: '',
};

const machine = (over: Partial<MachineDrillRow>): MachineDrillRow =>
  ({
    id: over.code ?? 'x',
    code: 'x',
    segment: 'CNC',
    category: 'VMC',
    cell: null,
    location: null,
    make: 'Hi-Life',
    model: 'V-500',
    serial: null,
    controller: 'Fanuc Oi-MF',
    controllerModel: 'a02b-0338',
    controllerSerial: null,
    year: 2020,
    purchasedOn: null,
    powerKw: null,
    capacityKva: null,
    assetCode: null,
    status: 'active',
    criticality: null,
    excludedFromProduction: false,
    metadata: {},
    ...over,
  }) as MachineDrillRow;

const fleet = [
  machine({ code: 'VC-1' }),
  machine({ code: 'VC-2', controller: 'FANUC 0i-MF Plus', controllerModel: '' }),
  machine({
    code: 'TC-1',
    category: 'Turning Center',
    controller: 'Mitsubishi M80',
    make: 'cosmos',
  }),
  machine({ code: 'VC-3', controller: 'Siemens 828D', year: 2010, excludedFromProduction: true }),
];
const broke = new Map([
  ['VC-1', { count: 3, hours: 4.5 }],
  ['VC-2', { count: 1, hours: 1 }],
]);
const ctx = { t, c, asOf: '2026-12-20', broke };
const head = (table: { header: { label: string }[] }) => table.header.map((h) => h.label);

describe('the register drill-downs (Bhaven review row 31)', () => {
  it('round-trips the row button id, keys with colons included', () => {
    expect(parseSplitAction(splitAction('make', 'You Ji / Cosmos'))).toEqual({
      kind: 'make',
      key: 'You Ji / Cosmos',
    });
    expect(parseSplitAction(splitAction('category', 'A:B'))).toEqual({
      kind: 'category',
      key: 'A:B',
    });
    expect(parseSplitAction('split:nope:x')).toBeNull();
    expect(parseSplitAction('something')).toBeNull();
  });

  it('reads brand, make and category the way the register splits do', () => {
    expect(fleet.map((m) => splitOf('controller', m))).toEqual([
      'Fanuc',
      'Fanuc',
      'Mitsubishi',
      'Siemens',
    ]);
    expect(splitOf('make', fleet[2]!)).toBe('Cosmos');
    expect(splitOf('category', fleet[2]!)).toBe('Turning Center');
  });

  it('opens Fanuc by series and by control unit, with every machine as entered', () => {
    const page = splitDrill({ kind: 'controller', key: 'Fanuc' }, fleet, ctx)!;
    expect(page.title).toBe('Fanuc controllers');
    expect(page.kpis.map((k) => [k.label, k.value])).toEqual([
      ['Machines', '2'],
      ['Series', '2'],
      ['Avg age', '6.0 yrs'],
    ]);
    const [series, units, list] = page.tables;
    expect(head(series!)).toEqual([
      'Series',
      'Machines',
      'Avg age',
      'Control units',
      'Breakdowns',
      'BD hrs',
      'Machine IDs',
    ]);
    expect(series!.rows.map((r) => r.map((cell) => cell.text))).toEqual([
      ['Oi-MF', '1', '6.0', '1', '3', '4.5', 'VC-1'],
      ['Oi-MF Plus', '1', '6.0', '1', '1', '1.0', 'VC-2'],
    ]);
    expect(units!.rows.map((r) => r[0]!.text)).toEqual(['A02B-0338', 'Not recorded']);
    expect(head(list!)).toEqual([
      'Machine',
      'Category',
      'Series',
      'Control unit',
      'Controller (as entered)',
      'Controller model (as entered)',
      'Age (yrs)',
      'In production data',
    ]);
    expect(list!.rows[1]!.map((cell) => cell.text)).toEqual([
      'VC-2',
      'VMC',
      'Oi-MF Plus',
      'Not recorded',
      'FANUC 0i-MF Plus',
      '—',
      '6.0',
      'Yes',
    ]);
    expect(list!.rows[0]![0]!.chip).toMatchObject({ kind: 'machine', id: 'VC-1' });
  });

  it('opens a make by model and a category by make, with the controllers on them', () => {
    const make = splitDrill({ kind: 'make', key: 'Hi-Life' }, fleet, ctx)!;
    expect(make.tables.map((x) => x.id)).toEqual(['models', 'controllers', 'machines']);
    expect(make.tables[0]!.rows[0]!.map((cell) => cell.text).slice(0, 3)).toEqual([
      'V-500',
      'VMC',
      '3',
    ]);
    const category = splitDrill({ kind: 'category', key: 'VMC' }, fleet, ctx)!;
    expect(category.title).toBe('VMC');
    expect(category.kpis[1]).toMatchObject({ label: 'Makes', value: '1' });
    expect(category.tables[2]!.rows.map((r) => r[6]!.text)).toEqual(['Yes', 'Yes', 'No']);
  });

  it('says nothing is there rather than drawing an empty page', () => {
    expect(splitDrill({ kind: 'make', key: 'Nobody' }, fleet, ctx)).toBeNull();
  });

  it('reads breakdowns by machine code from the machine-page figure only when it is ready', () => {
    const value = {
      byMachine: {
        a: { machine: { code: 'VC-1' }, breakdowns: { count: 2, hours: 3.5 } },
        b: { machine: { code: 'VC-9' }, breakdowns: null },
      },
    };
    const ready = { figures: [{ key: 'machine-page', status: 'ready', value }] } as never;
    expect([...breakdownsByMachine(ready)]).toEqual([['VC-1', { count: 2, hours: 3.5 }]]);
    const stale = { figures: [{ key: 'machine-page', status: 'stale', value }] } as never;
    expect(breakdownsByMachine(stale).size).toBe(0);
  });
});
