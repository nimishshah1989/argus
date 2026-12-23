import type { PmSetupMachine } from '@uptimo/shared/pm-setup';
import { describe, expect, it } from 'vitest';
import { changesOf, dayText, draftsOf, fillDates, fullDays, needsReason } from './setup-model.js';

const TYPE = '10000000-0000-4000-8000-000000000001';
const machine = (n: number, over: object = {}): PmSetupMachine => ({
  id: `m${n}`,
  code: `TC-${n}`,
  cell: '1',
  pms: [
    {
      ...{ typeId: TYPE, active: true, offReason: null, ownDays: null },
      ...{ nextOn: '2027-01-04', planned: true, ...over },
    },
  ],
});
const drafts = (...list: PmSetupMachine[]) => draftsOf(list, TYPE);

describe('first dates', () => {
  it('spreads them over the round in the machines’ order, never on a Sunday', () => {
    const filled = fillDates(drafts(machine(1), machine(2), machine(3)), '2027-01-02', 7);
    // Sat 2, then +2 = Mon 4, then +4 = Wed 6
    expect(filled.map((one) => one.day)).toEqual(['2027-01-02', '2027-01-04', '2027-01-06']);
    const same = fillDates(drafts(machine(1), machine(2)), '2027-01-03', null);
    expect(same.map((one) => one.day)).toEqual(['2027-01-04', '2027-01-04']);
  });

  it('leaves out a machine that does not have the PM', () => {
    const list = drafts(machine(1, { active: false, nextOn: null }), machine(2));
    expect(fillDates(list, '2027-01-05', 7).map((one) => one.day)).toEqual(['', '2027-01-05']);
  });
});

describe('days that are too full', () => {
  const many = drafts(...[1, 2, 3, 4, 5, 6].map((n) => machine(n)));

  it('warns by the hours of work, or by the machines while the time is not known', () => {
    expect(fullDays(many, { full: false, minutes: 30 })).toEqual([]);
    expect(fullDays(many, { full: false, minutes: 60 })).toMatchObject([
      { day: '2027-01-04', machines: 6, minutes: 360 },
    ]);
    expect(fullDays(many, { full: false, minutes: null })).toHaveLength(1);
    expect(fullDays(many.slice(0, 5), { full: false, minutes: null })).toEqual([]);
  });

  it('keeps full PMs to one a day, and names a day off', () => {
    expect(fullDays(many.slice(0, 2), { full: true, minutes: null })).toHaveLength(1);
    const sunday = drafts(machine(1, { nextOn: '2027-01-03' }));
    expect(fullDays(sunday, { full: false, minutes: 5 })).toMatchObject([{ off: true }]);
  });
});

describe('what a save sends', () => {
  it('leaves a day nobody planned empty, and sends it once somebody chooses it', () => {
    const [one] = drafts(machine(1, { planned: false }));
    expect(one!.day).toBe('');
    expect(changesOf([one!])).toEqual([]);
    expect(changesOf([{ ...one!, day: '2027-01-04' }])).toEqual([
      { machineId: 'm1', nextOn: '2027-01-04' },
    ]);
  });

  it('sends only what changed, and asks why a machine is left out', () => {
    const list = drafts(machine(1), machine(2), machine(3, { active: false, offReason: 'AMC' }));
    expect(changesOf(list)).toEqual([]);
    const edited = list.map((one, i) => ({
      ...one,
      on: i > 0,
      day: i === 1 ? '2027-01-08' : one.day,
    }));
    expect(needsReason(edited)?.code).toBe('TC-1');
    edited[0]!.reason = ' Full PM only ';
    expect(needsReason(edited)).toBeUndefined();
    expect(changesOf(edited)).toEqual([
      { machineId: 'm1', active: false, offReason: 'Full PM only' },
      { machineId: 'm2', nextOn: '2027-01-08' },
      { machineId: 'm3', active: true },
    ]);
  });
});

it('writes a day with its year only when it is another one', () => {
  expect(dayText('2027-01-04', '2027-02-01')).toBe('4 Jan');
  expect(dayText('2027-01-04', '2026-12-23')).toBe('4 Jan 2027');
});
