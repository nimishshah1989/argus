// ADR 0097: the pure rules of a PM checklist.
import { describe, expect, it } from 'vitest';
import type { PmChecklistItem } from '@uptimo/shared';
import {
  effectiveChecklist,
  followUpText,
  hasMandatory,
  limitText,
  mandatoryMissing,
  outOfLimit,
  pointName,
} from '../src/pm-checklist.js';

const tick = (point: number, extra: object = {}): PmChecklistItem => ({
  id: String(point),
  kind: 'tick',
  point,
  ...extra,
});
const reading = (point: number, metric: string, label: string, extra: object = {}) =>
  ({
    id: `${point}.${metric}`,
    kind: 'reading',
    point,
    metric,
    label,
    unit: 'mm',
    ...extra,
  }) as Extract<PmChecklistItem, { kind: 'reading' }>;

describe('effectiveChecklist', () => {
  const own = [tick(1)];
  const ofType = [tick(1), tick(2)];

  it('is the plan’s own list when it has points', () => {
    expect(effectiveChecklist(own, ofType)).toEqual(own);
  });
  it('is the machine type’s list when the plan’s own is empty', () => {
    expect(effectiveChecklist([], ofType)).toEqual(ofType);
  });
  it('is empty when neither has points', () => {
    expect(effectiveChecklist([], [])).toEqual([]);
  });
});

describe('mandatory points', () => {
  const list = [
    tick(1, { mandatory: true, label: 'Check the lubrication oil level' }),
    tick(2),
    tick(3, { mandatory: false }),
    reading(4, 'bx', 'Backlash X', { mandatory: true }),
    reading(4, 'bz', 'Backlash Z'),
  ];

  it('knows whether a list has one', () => {
    expect(hasMandatory(list)).toBe(true);
    expect(hasMandatory([tick(1), tick(2, { mandatory: false })])).toBe(false);
  });

  it('lists a mandatory tick left undone and a mandatory reading without a value', () => {
    const missing = mandatoryMissing(list, { undone: ['1', '2', '3'], readings: { '4.bz': 0.01 } });
    expect(missing.map((item) => item.id)).toEqual(['1', '4.bx']);
  });

  it('lists nothing when every mandatory point is done, whatever else is left', () => {
    expect(mandatoryMissing(list, { undone: ['2', '3'], readings: { '4.bx': 0 } })).toEqual([]);
  });

  it('names a point by its number and its text', () => {
    expect(pointName(list[0]!)).toBe('Point 1: Check the lubrication oil level');
    expect(pointName(list[1]!)).toBe('Point 2');
    expect(pointName(list[3]!)).toBe('Point 4: Backlash X');
  });
});

describe('readings out of limit', () => {
  const bx = reading(4, 'bx', 'Backlash X', { min: 0, max: 0.02 });
  const sr = reading(5, 'sr', 'Spindle run out', { max: 0.01 });
  const air = { ...reading(6, 'air', 'Air pressure', { min: 4 }), unit: 'bar' as const };
  const free = reading(7, 'tx', 'Taper X');
  const list = [tick(1), bx, sr, air, free];

  it('is a value below the lower or above the upper limit; the limits themselves are inside', () => {
    expect(outOfLimit(list, { '4.bx': 0.02, '5.sr': 0.01, '6.air': 4, '7.tx': 99 })).toEqual([]);
    expect(
      outOfLimit(list, { '4.bx': 0.03, '5.sr': 0.011, '6.air': 3.9 }).map((item) => item.id),
    ).toEqual(['4.bx', '5.sr', '6.air']);
    expect(outOfLimit(list, { '4.bx': -0.001 }).map((item) => item.id)).toEqual(['4.bx']);
  });

  it('never counts a reading that was not taken', () => {
    expect(outOfLimit(list, {})).toEqual([]);
  });

  it('says the limits in plain words', () => {
    expect(limitText(bx)).toBe('0 to 0.02 mm');
    expect(limitText(sr)).toBe('up to 0.01 mm');
    expect(limitText(air)).toBe('at least 4 bar');
  });

  it('words the follow-up task with each reading, its value, its unit and its limits', () => {
    expect(
      followUpText({ ref: 'WR-7', machineCode: 'VC-06' }, [bx, air], { '4.bx': 0.05, '6.air': 3 }),
    ).toBe(
      'PM WR-7 on VC-06: readings out of limit. Backlash X 0.05 mm (limit 0 to 0.02 mm); Air pressure 3 bar (limit at least 4 bar).',
    );
  });

  it('keeps a very long list inside one ticket and says how many more there are', () => {
    const many = Array.from({ length: 300 }, (_, i) =>
      reading(i + 1, 'bx', `Backlash of the long-named axis number ${i + 1}`, { max: 0.02 }),
    );
    const readings = Object.fromEntries(many.map((item) => [item.id, 0.5]));
    const text = followUpText({ ref: 'WR-7', machineCode: null }, many, readings);
    expect(text.length).toBeLessThanOrEqual(2000);
    expect(text.startsWith('PM WR-7: readings out of limit.')).toBe(true);
    expect(text).toMatch(/; and \d+ more\.$/);
  });
});
