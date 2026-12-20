import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import { factsOf } from './facts.js';
import { dayLevel } from './model.js';
import { workFlowSample } from './sample.js';

const t = ((key: string) => (en as Record<string, string>)[key] ?? key) as never;

/** Bhaven's review row 69: the Work flow page as the old one. */
describe('the Work flow page as the old one', () => {
  it('colours a day by hours logged, full at 8 hours', () => {
    expect(dayLevel(8 * 60)).toBe(5);
    expect(dayLevel(12 * 60)).toBe(5);
    expect(dayLevel(30)).toBe(1);
    expect(dayLevel(4 * 60)).toBeLessThan(dayLevel(8 * 60));
  });

  it('lists the old figures in the old order', () => {
    const facts = factsOf(t, workFlowSample().metrics);
    expect(facts.map((f) => f.id)).toEqual([
      'responseAvg',
      'response',
      'handsOnAvg',
      'handsOn',
      'raised',
      'paused',
      'handed',
      'shared',
      'logged',
    ]);
    expect(facts.every((f) => !f.label.includes('.'))).toBe(true);
  });
});
