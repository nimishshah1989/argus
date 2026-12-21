// ADR 0097: the checklists read from the plant's reference tool, checked against the contract they are stored under.
import { describe, expect, it } from 'vitest';
import { PM_MEASUREMENT_LABELS, pmChecklistSchema } from '@uptimo/shared/pm';
import { PM_CHECKLISTS } from './pm-checklists.js';

const of = (category: string) => PM_CHECKLISTS.find((entry) => entry.category === category)!.items;
const count = (category: string, kind: 'tick' | 'reading') =>
  of(category).filter((item) => item.kind === kind).length;

describe('the PM checklists per machine type', () => {
  it('names each machine type once', () => {
    const names = PM_CHECKLISTS.map((entry) => entry.category);
    expect(names).toEqual([
      'Turning Center',
      'Vertical Machining Center',
      'Vertical Turning Lathe',
    ]);
    expect(new Set(names).size).toBe(names.length);
  });

  it('holds lists the contract accepts: every id once, known measurements, millimetres', () => {
    for (const entry of PM_CHECKLISTS) {
      expect(pmChecklistSchema.safeParse(entry.items).success, entry.category).toBe(true);
      for (const item of entry.items) {
        if (item.kind !== 'reading') continue;
        expect(item.label).toBe(PM_MEASUREMENT_LABELS[item.metric]);
        expect(item.id).toBe(`${item.point}.${item.metric}`);
        expect(item.unit).toBe('mm');
      }
    }
  });

  it('has the points and measurements of the uploaded reports', () => {
    expect([count('Turning Center', 'tick'), count('Turning Center', 'reading')]).toEqual([26, 6]);
    expect([
      count('Vertical Machining Center', 'tick'),
      count('Vertical Machining Center', 'reading'),
    ]).toEqual([38, 9]);
    expect([
      count('Vertical Turning Lathe', 'tick'),
      count('Vertical Turning Lathe', 'reading'),
    ]).toEqual([26, 5]);
    expect(
      of('Vertical Turning Lathe')
        .filter((item) => item.kind === 'reading')
        .map((item) => item.id),
    ).toEqual(['27.bx', '27.bz', '28.txz', '28.tyz', '29.cr']);
  });

  it('invents nothing: no limit, no mandatory mark and no text the source does not state', () => {
    for (const item of PM_CHECKLISTS.flatMap((entry) => entry.items)) {
      expect(item.mandatory).toBeUndefined();
      if (item.kind === 'tick') expect(item.label).toBeUndefined();
      else expect([item.min, item.max]).toEqual([undefined, undefined]);
    }
  });
});
