import { describe, expect, it } from 'vitest';
import { fcRng, quantile, quantilesOf } from '../src/analytics/a9-forecast-sim.js';

// quantilesOf partitions instead of sorting; it must give exactly the nearest-rank value `quantile` gives.

const QS = [0.1, 0.5, 0.8, 0.9] as const;

function sample(seed: number, length: number, distinct: number): number[] {
  const rng = fcRng(seed);
  return Array.from({ length }, () =>
    rng() < 0.4 ? 0 : Math.floor(rng() * distinct) * 0.25 + (distinct > 50 ? rng() : 0),
  );
}

describe('quantilesOf', () => {
  it('equals quantile at every rank for lists of many sizes, with and without ties', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const length = seed % 7 === 0 ? seed % 5 : 1 + ((seed * 37) % 1500);
      const values = sample(seed, length, seed % 2 === 0 ? 4 : 400);
      expect(quantilesOf(values, QS)).toEqual(QS.map((q) => quantile(values, q)));
      expect(quantilesOf(Float64Array.from(values), QS)).toEqual(
        QS.map((q) => quantile(values, q)),
      );
    }
  });

  it('answers 0 for an empty list and leaves the input untouched', () => {
    expect(quantilesOf([], QS)).toEqual([0, 0, 0, 0]);
    const values = Float64Array.from([5, 1, 4, 2, 3]);
    expect(quantilesOf(values, [0.5])).toEqual([3]);
    expect([...values]).toEqual([5, 1, 4, 2, 3]);
  });
});
