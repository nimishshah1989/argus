import { describe, expect, it } from 'vitest';
import { latestAccuracy, monthName, percent } from './model.js';

describe('part and fault learning page', () => {
  it('writes shares and months plainly', () => {
    expect(percent(0.756)).toBe('76%');
    expect(percent(null)).toBe('—');
    expect(monthName('2026-12')).toBe('Dec 2026');
  });

  it("takes the newest month's figure for each field", () => {
    const row = (month: string, kind: 'system' | 'part', right: number) => ({
      month,
      kind,
      agreed: 1,
      corrected: 0,
      missed: 0,
      rightFirstTime: right,
    });
    expect(latestAccuracy([row('2026-11', 'part', 0.2), row('2026-12', 'part', 0.5)])).toEqual({
      month: '2026-12',
      byKind: { part: 0.5 },
    });
    expect(latestAccuracy([])).toBeNull();
  });
});
