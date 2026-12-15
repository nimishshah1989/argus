// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { monthCombo } from './View.js';

const chart = (series: { name: string; values: number[] }[]) => ({
  id: 'months',
  sub: '',
  aria: '',
  spec: {
    kind: 'line' as const,
    title: 'Month on month',
    categoryLabel: 'Month',
    categories: ['May 26', 'Jun 26'],
    series,
  },
});

describe('the months as a combo', () => {
  it('draws breakdowns as bars and hours as a line, in calendar order', () => {
    const spec = monthCombo(
      chart([
        { name: 'Breakdowns', values: [90, 112] },
        { name: 'Hours', values: [400, 660.4] },
      ]),
    );
    expect(spec.kind).toBe('mixed');
    if (spec.kind !== 'mixed') return;
    expect(spec.categories).toEqual(['May 26', 'Jun 26']);
    expect(spec.bars[0]!.values).toEqual([90, 112]);
    expect(spec.line?.values).toEqual([400, 660.4]);
  });

  it('keeps a one-series chart as the engine drew it', () => {
    const one = chart([{ name: 'Hours', values: [1, 2] }]);
    expect(monthCombo(one)).toBe(one.spec);
  });
});
