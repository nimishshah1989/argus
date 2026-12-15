import { describe, expect, it } from 'vitest';
import { deltaOf, periodFor, readyTone } from './model.js';

describe('audit pack periods', () => {
  it('last month is the whole previous calendar month, across a year end and a short month', () => {
    expect(periodFor('lastMonth', '2026-12-15')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(periodFor('lastMonth', '2027-01-09')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodFor('lastMonth', '2026-03-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });

  it('last quarter is the previous calendar quarter, including in the first quarter of a year', () => {
    expect(periodFor('lastQuarter', '2026-12-15')).toEqual({
      from: '2026-07-01',
      to: '2026-09-30',
    });
    expect(periodFor('lastQuarter', '2027-02-10')).toEqual({
      from: '2026-10-01',
      to: '2026-12-31',
    });
  });

  it('last 12 months is 365 days ending today', () => {
    expect(periodFor('last12', '2026-12-15')).toEqual({ from: '2025-12-16', to: '2026-12-15' });
  });
});

describe('audit pack figures', () => {
  const base = { pmCompliance: 80, breakdowns: 10, mttr: 2, mtbf: 100, availability: 97 };
  it('says whether a change is better by what the figure means', () => {
    expect(deltaOf('pmCompliance', { ...base, pmCompliance: 90 }, base)).toEqual({
      change: 10,
      better: true,
    });
    expect(deltaOf('breakdowns', { ...base, breakdowns: 12 }, base)).toEqual({
      change: 2,
      better: false,
    });
    expect(deltaOf('mttr', { ...base, mttr: 1.5 }, base)).toEqual({ change: -0.5, better: true });
    expect(deltaOf('mtbf', base, base)).toEqual({ change: 0, better: null });
  });
  it('has no change to show when a figure was not recorded in either period', () => {
    expect(deltaOf('mttr', { ...base, mttr: null }, base)).toBeNull();
  });
  it('colours readiness red under half, amber until complete, green at 100', () => {
    expect([readyTone(20), readyTone(70), readyTone(100)]).toEqual(['loss', 'risk', 'gain']);
  });
});
