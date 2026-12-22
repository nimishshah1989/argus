import { describe, expect, it } from 'vitest';
import { niceMax } from '../src/modules/reports/report-chart.js';

/** Bug sweep re-check 22 Dec: a breakdown-count axis read 1.3, 2.5, 3.8 and 12.5, 37.5. */
const ticks = (max: number) => [0.25, 0.5, 0.75, 1].map((step) => niceMax(max) * step);

describe('report chart axis ticks', () => {
  it('keeps a small count axis on whole numbers', () => {
    for (const max of [1, 3, 5, 7, 12, 18, 37, 50]) {
      for (const tick of ticks(max)) expect(Number.isInteger(tick), `${max}: ${tick}`).toBe(true);
      expect(niceMax(max)).toBeGreaterThanOrEqual(max);
    }
  });

  it('rounds a large axis to round steps', () => {
    expect(niceMax(5)).toBe(8);
    expect(niceMax(50)).toBe(80);
    expect(niceMax(330)).toBe(400);
  });
});
