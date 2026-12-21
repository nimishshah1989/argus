import { describe, expect, it } from 'vitest';
import { parseArgs } from '../../../tools/demo-company.js';
import { demoBreakdowns } from '../src/seed/demo-breakdowns.js';
import { DEMO_MACHINES, demoMachines, demoPlant } from '../src/seed/demo-data.js';

/** `pnpm load:plant`: the demo company grown to Cosmos's size, still invented, for load tests. */
describe('the load-test plant on paper', () => {
  const size = { times: 196 / DEMO_MACHINES, days: 2 * 365 };

  it('is the demo at size 1, so the demo does not move', () => {
    expect(DEMO_MACHINES).toBe(36);
    expect(demoMachines(1)).toEqual(demoMachines());
    expect(demoBreakdowns('2026-12-14', { times: 1, days: 365 })).toEqual(
      demoBreakdowns('2026-12-14'),
    );
  });

  it('has about Cosmos’s 196 machines and 6,451 tickets, on its own machines, ending yesterday', () => {
    const plant = demoPlant('2026-12-14', size.times);
    const codes = new Set(plant.machines.map((machine) => machine.code));
    const rows = demoBreakdowns('2026-12-14', size);
    expect(codes.size).toBe(plant.machines.length);
    expect(plant.machines.length).toBeGreaterThanOrEqual(190);
    expect(plant.machines.length).toBeLessThanOrEqual(200);
    expect(plant.pmPlans).toHaveLength(plant.machines.length);
    expect(rows.length).toBeGreaterThan(5_500);
    expect(rows.length).toBeLessThan(7_500);
    expect(rows[0]?.date).toBe('14-12-2024'); // 730 days back over a leap day
    expect(rows.at(-1)?.date).toBe('13-12-2026');
    for (const row of rows) expect(codes.has(row.machineId)).toBe(true);
    // Every ticket keeps its own record id: the importer keys on it.
    expect(new Set(rows.map((row) => row.recordId)).size).toBe(rows.length);
  });

  it('reads --machines and --years, and refuses nonsense', () => {
    expect(parseArgs(['create', '--machines', '196', '--years', '2'])).toEqual({
      reset: false,
      asOf: null,
      allowRemote: false,
      size: { times: 196 / DEMO_MACHINES, days: 730 },
    });
    expect(parseArgs(['create', '--years', '3']).size).toEqual({ times: 1, days: 1095 });
    expect(() => parseArgs(['create', '--machines', '0'])).toThrow('usage');
    expect(() => parseArgs(['create', '--machines', '35'])).toThrow('usage');
    expect(() => parseArgs(['create', '--years', 'two'])).toThrow('usage');
    expect(() => parseArgs(['create', '--years', '11'])).toThrow('usage');
  });
});
