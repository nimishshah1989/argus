import { describe, expect, it } from 'vitest';
import type { PmAnalysisRow } from '@uptimo/shared/pm-analysis';
import { pmAnalysis, pmGroup } from '../src/pm-analysis.js';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function pm(
  n: number,
  over: Partial<PmAnalysisRow> & { category?: string | null } = {},
): PmAnalysisRow {
  return {
    reportId: ID(n),
    ticketId: ID(100 + n),
    ref: `PM-${n}`,
    machineId: ID(200 + n),
    machineCode: `TC-${n}`,
    category: 'Turning Center',
    cell: 'A',
    date: '2026-12-01',
    minutes: 120,
    points: { total: 32, ticked: 32 },
    ...over,
  };
}

describe('PM analytics (ADR 0315, PM20)', () => {
  it('averages the time over the PMs that record one, never reading a missing time as zero', () => {
    const group = pmGroup([
      pm(1, { minutes: 100 }),
      pm(2, { minutes: 200 }),
      pm(3, { minutes: null }),
    ]);
    expect(group).toMatchObject({ pms: 3, timed: 2, avgMinutes: 150 });
  });

  it('reads the ticked share over the points asked, leaving out PMs with no checklist', () => {
    const group = pmGroup([
      pm(1, { points: { total: 30, ticked: 27 } }),
      pm(2, { points: { total: 10, ticked: 10 } }),
      pm(3, { points: null }),
      pm(4, { points: { total: 0, ticked: 0 } }),
    ]);
    expect(group).toMatchObject({ withPoints: 2, tickedPct: 92.5 });
  });

  it('has no average and no share with nothing to read', () => {
    expect(pmGroup([pm(1, { minutes: null, points: null })])).toEqual({
      pms: 1,
      timed: 0,
      avgMinutes: null,
      withPoints: 0,
      tickedPct: null,
    });
  });

  it('counts the PMs filed with every point ticked and with some left', () => {
    const reply = pmAnalysis({ from: '2026-12-01', to: '2026-12-31' }, [
      pm(1, { points: { total: 30, ticked: 30 } }),
      pm(2, { points: { total: 30, ticked: 20 } }),
      pm(3, { points: null }),
    ]);
    expect(reply.all).toMatchObject({
      pms: 3,
      allTicked: 1,
      someUnticked: 1,
      pointsTotal: 60,
      pointsTicked: 50,
    });
  });

  it('groups by category, longest average first, machines with no category last', () => {
    const reply = pmAnalysis({ from: '2026-12-01', to: '2026-12-31' }, [
      pm(1, { category: 'VMC', minutes: 90 }),
      pm(2, { category: 'Turning Center', minutes: 240 }),
      pm(3, { category: 'Turning Center', minutes: 120 }),
      pm(4, { category: null, minutes: 600 }),
      pm(5, { category: '  ', minutes: 30 }),
    ]);
    expect(reply.byCategory.map((g) => [g.category, g.pms, g.avgMinutes])).toEqual([
      ['Turning Center', 2, 180],
      ['VMC', 1, 90],
      [null, 2, 315],
    ]);
  });

  it('lists the PMs newest first', () => {
    const reply = pmAnalysis({ from: '2026-11-01', to: '2026-12-31' }, [
      pm(1, { date: '2026-11-03' }),
      pm(2, { date: '2026-12-09' }),
      pm(3, { date: '2026-12-09', machineCode: 'TC-10' }),
    ]);
    expect(reply.rows.map((r) => r.reportId)).toEqual([ID(2), ID(3), ID(1)]);
  });
});
