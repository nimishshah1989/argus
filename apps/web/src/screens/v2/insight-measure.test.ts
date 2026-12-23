import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import { outlierTakeaway } from './insight.js';

const t = (key: string) => (en as Record<string, string>)[key] ?? key;

describe('a note names what it measures', () => {
  it('opens with the measure and puts the figure beside its owner, never beside the average', () => {
    const items = [
      { name: 'A', value: 10, shown: '10.00' },
      { name: 'B', value: 10, shown: '10.00' },
      { name: 'C', value: 40, shown: '40.00' },
    ];
    expect(outlierTakeaway(items, t, { measure: 'BD Hours' }).text).toBe(
      'BD Hours: C has 40.00, 4.0× the average of the others.',
    );
  });
});
