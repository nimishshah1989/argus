// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { causeBars, causeFacts, type CauseBarWords } from './cause-bars.js';

const words: CauseBarWords = {
  title: 'T',
  sub: 'S',
  aria: 'A',
  category: 'Make and model',
  value: 'Hours',
  causes: { oem: 'Maker', install: 'Install', ours: 'Ours', undecided: 'Open' },
};

const tables = [
  {
    title: 'Machines',
    header: ['Machine', 'Make and model', 'Hours'],
    rows: [
      ['VC-1', 'Acme V5', '6'],
      ['VC-2', 'Acme V5', '2'],
      ['TC-9', 'Zeta T2', '3'],
    ],
  },
  {
    title: 'Every breakdown',
    header: ['Date', 'Machine', 'Problem', 'Action taken', 'Hours', 'In warranty', 'Cause'],
    rows: [
      ['1-12-2026', 'VC-1', 'p', 'a', '4', 'Yes', 'OEM / build defect'],
      ['2-12-2026', 'VC-1', 'p', 'a', '2', 'Yes', 'Not decided'],
      ['3-12-2026', 'VC-2', 'p', 'a', '2', 'Yes', 'Our side'],
      ['4-12-2026', 'TC-9', 'p', 'a', '3', 'No', 'Installation / commissioning'],
    ],
    rowTicketIds: ['t1', 't2', 't3', 't4'],
  },
];

describe('the stacked cause bars on OEM', () => {
  it('groups hours by make and model, largest on top, one series per cause that has hours', () => {
    const spec = causeBars(causeFacts(tables), {}, words)!;
    expect(spec.categories).toEqual(['Zeta T2', 'Acme V5']);
    expect(spec.series.map((s) => [s.name, s.values])).toEqual([
      ['Maker', [0, 4]],
      ['Install', [3, 0]],
      ['Ours', [0, 2]],
      ['Open', [0, 2]],
    ]);
    expect(spec.stacked).toBe(true);
  });

  it('moves a cause saved on the page at once', () => {
    const spec = causeBars(causeFacts(tables), { t2: 'oem' }, words)!;
    expect(spec.series.find((s) => s.name === 'Maker')?.values).toEqual([0, 6]);
    expect(spec.series.some((s) => s.name === 'Open')).toBe(false);
  });

  it('draws nothing without a breakdown table or hours', () => {
    expect(causeBars(causeFacts([tables[0]!]), {}, words)).toBeNull();
  });
});
