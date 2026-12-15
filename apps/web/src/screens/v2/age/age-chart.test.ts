// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ageChart } from './adapter.js';

const t = (key: string) => key;
const kpi = (label: string, value: string) => ({ label, value, sub: null });

describe('the age combo', () => {
  it('draws each band as bars of hours and a line of the average per machine', () => {
    const chart = ageChart(
      [
        { total: kpi('Under 1 year', '120.5 hrs'), average: kpi('Under 1 year', '6.0 hrs') },
        { total: kpi('1 to 5 years', '300 hrs'), average: kpi('1 to 5 years', '—') },
      ],
      t,
    )!;
    expect(chart.spec.categories).toEqual(['Under 1 year', '1 to 5 years']);
    expect(chart.spec.bars[0]!.values).toEqual([120.5, 300]);
    expect(chart.spec.line!.values).toEqual([6, undefined]);
  });

  it('draws nothing for one band', () => {
    expect(ageChart([{ total: kpi('All', '1'), average: kpi('All', '1') }], t)).toBeUndefined();
  });
});
