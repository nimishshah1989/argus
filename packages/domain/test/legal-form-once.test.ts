import { DEFAULT_PROFILE } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import { actionCenterNudges } from '../src/analytics/action-center-rules.js';
import type { AmcLine, EngineData, LegalLine, MachineRow } from '../src/index.js';

/** ADR 0344: a legal nudge prints the form once, whether the plant typed "13", "Form 13" or "Form No 11". */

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

const legal = (id: string, form: string | null): LegalLine => ({
  id,
  machineId: 'M-2',
  tid: id,
  name: 'Pressure vessel test',
  form,
  last: null,
  months: 0,
  cert: null,
  dueOn: '2026-11-14',
  itemKey: id,
});

const titleOf = (form: string | null) =>
  actionCenterNudges({
    data: plant([], [legal('l', form)]),
    asOf: AS_OF,
    profile: DEFAULT_PROFILE,
  })[0]?.title;

describe('a legal nudge names its form once', () => {
  it('a bare number reads "(Form 13)"', () => {
    expect(titleOf('13')).toBe('M-2: Pressure vessel test (Form 13) due in 3 days');
  });

  it('a form typed with the word reads as typed', () => {
    expect(titleOf('Form 13')).toBe('M-2: Pressure vessel test (Form 13) due in 3 days');
    expect(titleOf('form no 11')).toBe('M-2: Pressure vessel test (form no 11) due in 3 days');
  });

  it('no form prints no brackets; a word that only starts with "form" is not a form word', () => {
    expect(titleOf(null)).toBe('M-2: Pressure vessel test due in 3 days');
    expect(titleOf('  ')).toBe('M-2: Pressure vessel test due in 3 days');
    expect(titleOf('Formal 2')).toBe('M-2: Pressure vessel test (Form Formal 2) due in 3 days');
  });
});
