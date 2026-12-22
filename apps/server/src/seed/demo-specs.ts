import { modelKey, type SpecKey } from '@uptimo/shared/machine-specs';
import type { KeptSpecs, ModelRow } from '../modules/plant/seed.js';
import type { MachineSeed } from './cosmos-data.js';

/**
 * Invented maker specs for the demo's CNC models (ADR 0280), so its Capacity by size page has sizes, backups and a
 * part finder to show. Every number is made up from the model's own number (VC700 → 700 mm X travel), so the sizes
 * line up the way a real fleet's do. Two cases are left on purpose: the smallest machining centre model has no table
 * load (it shows "missing") and the conventional lathes and grinders have no specs at all.
 */

type Values = Partial<Record<SpecKey, number | string>>;
export type DemoModel = Omit<ModelRow, 'updatedAt'>;

const step = (value: number, by: number): number => Math.round(value / by) * by;

function tableSpecs(size: number, horizontal: boolean): Values {
  const x = horizontal ? 400 + size * 75 : 300 + size * 100;
  const y = horizontal ? x : step(x * 0.55, 50);
  return {
    xTravel: x,
    yTravel: y,
    zTravel: y + 50,
    tableLength: horizontal ? step(x * 0.8, 50) : x + 200,
    tableWidth: horizontal ? step(x * 0.8, 50) : y,
    tableLoad: horizontal ? 300 + size * 100 : step(size * 130, 50),
    spindleToTable: y + 150,
    spindleSpeed: size >= 6 ? 6000 : 8000,
    spindleTaper: size >= 6 ? 'BT 50' : 'BT 40',
    toolCount: size >= 6 ? 30 : 24,
    toolLength: 250,
  };
}

function turningSpecs(size: number): Values {
  const diameter = 150 + size * 40;
  return {
    swingDiameter: diameter + 200,
    turningDiameter: diameter,
    turningLength: 200 + size * 75,
    chuckSize: size >= 6 ? 250 : 200,
    spindleSpeed: size >= 6 ? 3500 : 4500,
    toolCount: 12,
  };
}

/** The specs of one demo model, from its name (`VC700`, `TC400`); null for a kind that has none. */
export function demoSpecValues(
  model: string,
): { envelope: 'table' | 'turning'; values: Values } | null {
  const match = /^(TC|VC|HC)(\d)00$/.exec(model);
  if (!match) return null;
  const [, kind, digit] = match;
  const size = Number(digit);
  if (kind === 'TC') return { envelope: 'turning', values: turningSpecs(size) };
  return { envelope: 'table', values: tableSpecs(size, kind === 'HC') };
}

/** One saved model per CNC model in the fleet, each value kept as typed in on `at` (no sheet, no person). */
export function demoModels(machines: readonly MachineSeed[], at: string): DemoModel[] {
  const names = [...new Set(machines.filter((m) => m.segment === 'CNC').map((m) => m.model))]
    .filter((name): name is string => name !== null)
    .sort();
  const smallestVc = names.find((name) => name.startsWith('VC'));
  return names.flatMap((name) => {
    const found = demoSpecValues(name);
    if (!found) return [];
    const values = { ...found.values };
    if (name === smallestVc) delete values.tableLoad;
    const specs: KeptSpecs = Object.fromEntries(
      Object.entries(values).map(([key, value]) => [
        key,
        { value, by: null, at, fileName: null, page: null },
      ]),
    );
    return [
      {
        key: modelKey(name),
        name,
        make: null,
        envelope: found.envelope,
        aliases: [],
        specs,
      },
    ];
  });
}
