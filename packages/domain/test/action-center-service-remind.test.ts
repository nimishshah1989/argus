import { DEFAULT_PROFILE } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import { actionCenterNudges } from '../src/analytics/action-center-rules.js';
import type { AmcLine, EngineData, LegalLine, MachineRow } from '../src/index.js';

/**
 * ADR 0343: each service line carries its own reminder window (the Services page writes its heading's days onto every
 * line). A line inside its own window nudges, one outside it does not, and a line without one reads the plant
 * setting (default 15 days), as before.
 */

const AS_OF = '2026-11-11';

const machine = (id: string): MachineRow => ({
  id,
  code: id,
  segment: 'CNC',
  category: 'Turning Center',
  cell: '7',
  location: 'A',
  make: 'M',
  model: 'M',
  controller: null,
  year: null,
  purchasedOn: null,
  powerKw: null,
  capacityKva: null,
  assetCode: null,
  status: 'active',
  criticality: null,
  excludedFromProduction: false,
  metadata: {},
});

function plant(amc: AmcLine[], legal: LegalLine[]): EngineData {
  return {
    timeZone: 'Asia/Kolkata',
    machines: [machine('M-1'), machine('M-2')],
    moves: [],
    tickets: [],
    tasks: [],
    reports: [],
    people: [],
    lists: {},
    settings: { excludedMachineIds: [], problemFixes: {} },
    whyWhy: [],
    amc,
    legal,
  };
}

const amc = (id: string, endsOn: string, remindDays?: number): AmcLine => ({
  id,
  machineId: 'M-1',
  type: 'AMC (Comprehensive)',
  start: null,
  months: 0,
  vendor: null,
  noRenew: false,
  endsOn,
  itemKey: id,
  ...(remindDays === undefined ? {} : { remindDays }),
});

const legal = (id: string, dueOn: string, remindDays?: number): LegalLine => ({
  id,
  machineId: 'M-2',
  tid: id,
  name: 'Pressure vessel test',
  form: '13',
  last: null,
  months: 0,
  cert: null,
  dueOn,
  itemKey: id,
  ...(remindDays === undefined ? {} : { remindDays }),
});

const keysOf = (data: EngineData) =>
  actionCenterNudges({ data, asOf: AS_OF, profile: DEFAULT_PROFILE }).map((n) => n.key);

describe('service lines remind inside their own window', () => {
  it('a 30-day line 25 days out nudges; a 15-day line 25 days out does not', () => {
    const keys = keysOf(
      plant(
        [amc('a-30', '2026-12-06', 30), amc('a-15', '2026-12-06', 15)],
        [legal('l-30', '2026-12-06', 30), legal('l-15', '2026-12-06', 15)],
      ),
    );
    expect(keys).toContain('amc|a-30|2026-12-06');
    expect(keys).not.toContain('amc|a-15|2026-12-06');
    expect(keys).toContain('legal|l-30|2026-12-06');
    expect(keys).not.toContain('legal|l-15|2026-12-06');
  });

  it('a line without its own window reads the plant default of 15 days', () => {
    const keys = keysOf(plant([amc('a', '2026-11-20'), amc('b', '2026-12-06')], []));
    expect(keys).toContain('amc|a|2026-11-20');
    expect(keys).not.toContain('amc|b|2026-12-06');
  });

  it('a window of 0 nudges on the day and after, never before', () => {
    const keys = keysOf(
      plant([amc('today', '2026-11-11', 0), amc('tomorrow', '2026-11-12', 0)], []),
    );
    expect(keys).toContain('amc|today|2026-11-11');
    expect(keys).not.toContain('amc|tomorrow|2026-11-12');
  });
});
