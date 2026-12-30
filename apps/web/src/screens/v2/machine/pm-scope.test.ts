import { describe, expect, it } from 'vitest';
import type { PmPlanReply } from '@uptimo/shared';
import { commonDays, keepText, machinesOfType, spreadOf } from './pm-scope.js';

const plan = (id: string, machineId: string | null, intervalDays: number, active = true) =>
  ({
    id,
    machineId,
    category: machineId ? null : 'VMC',
    intervalDays,
    active,
  }) as unknown as PmPlanReply;
const machines = ['01', '04', '07', '09', '11'].map((n) => ({ id: `m${n}`, code: `VC-${n}` }));

describe('all machines of the type, or only this one (S86)', () => {
  it('moves the type and its copies, and names the machines that keep their own setting', () => {
    const plans = [
      plan('type', null, 90),
      plan('p01', 'm01', 90), // a copy made by PM setup: follows
      plan('p04', 'm04', 60), // its own setting: stays
      plan('p09', 'm09', 30),
      plan('p07', 'm07', 120, false), // switched off: as if none
    ];
    expect(spreadOf(machines, plans, 'm11', 45)).toEqual({
      total: 5,
      follow: ['VC-01', 'VC-07'],
      keep: [
        { code: 'VC-04', days: 60 },
        { code: 'VC-09', days: 30 },
      ],
      copies: ['p01'],
    });
  });

  it('reads a type without a plan by the interval most of its machines run (plans loaded one per machine)', () => {
    const plans = [
      plan('p01', 'm01', 90),
      plan('p04', 'm04', 60),
      plan('p07', 'm07', 90),
      plan('p11', 'm11', 90),
    ];
    const spread = spreadOf(machines, plans, 'm11', 45);
    expect(spread.copies).toEqual(['p01', 'p07']);
    expect(spread.keep).toEqual([{ code: 'VC-04', days: 60 }]);
    expect(commonDays([plan('a', 'm01', 30), plan('b', 'm04', 60)])).toBeNull();
  });

  it('counts a machine already on the new interval as following, with nothing to change', () => {
    const spread = spreadOf(machines, [plan('p04', 'm04', 45)], 'm11', 45);
    expect(spread.keep).toEqual([]);
    expect(spread.copies).toEqual([]);
  });

  it('finds the machines of a type whatever the case, and shortens a long list', () => {
    expect(
      machinesOfType([{ category: 'vmc' }, { category: 'VMC' }, { category: null }], 'VMC'),
    ).toHaveLength(2);
    const words = {
      one: (c: string, d: number) => `${c} (${d})`,
      more: (n: number) => `${n} more`,
    };
    const keep = Array.from({ length: 8 }, (_, i) => ({ code: `M${i}`, days: 30 }));
    expect(keepText(keep, words, 2)).toBe('M0 (30), M1 (30), 6 more');
  });
});
