import { describe, expect, it } from 'vitest';
import type { PmAnalysisReply } from '@uptimo/shared/pm-analysis';
import { hasPointsLeft, longestCategory, pmAnalysisTiles, rowHref } from './model.js';
import { PM_ANALYSIS_SAMPLE as sample } from './sample.js';

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key} ${Object.values(values).join('/')}` : key;
const tile = (reply: PmAnalysisReply, id: string) =>
  pmAnalysisTiles(reply, t).find((one) => one.id === id)!;

describe('PM analytics page', () => {
  it('prints the points, the PMs with some left, the average time and the longest category', () => {
    expect(tile(sample, 'pman.points')).toMatchObject({
      value: '95.3%',
      sub: 'pman.kpi.points.sub 61/64/2',
    });
    expect(tile(sample, 'pman.left')).toMatchObject({ value: '1', status: 'watch' });
    expect(tile(sample, 'pman.time')).toMatchObject({
      value: '2 h 15 min',
      sub: 'pman.kpi.time.sub 2/3',
    });
    expect(tile(sample, 'pman.longest')).toMatchObject({
      value: '3 h 0 min',
      sub: 'pman.kpi.longest.sub Turning Center/1',
    });
  });

  it('shows a dash, never a good zero, when no PM had a checklist or a time', () => {
    const bare: PmAnalysisReply = {
      ...sample,
      all: {
        ...sample.all,
        timed: 0,
        avgMinutes: null,
        withPoints: 0,
        tickedPct: null,
        allTicked: 0,
        someUnticked: 0,
        pointsTotal: 0,
        pointsTicked: 0,
      },
      byCategory: [{ ...sample.byCategory[1]!, timed: 0, avgMinutes: null }],
    };
    expect(pmAnalysisTiles(bare, t).map((one) => one.value)).toEqual(['–', '–', '–', '–']);
    expect(tile(bare, 'pman.left').status).toBeUndefined();
    expect(longestCategory(bare)).toBeNull();
  });

  it('opens a PM on its report and a plant log line on its machine', () => {
    expect(rowHref(sample.rows[0]!)).toBe(`/desk/${sample.rows[0]!.ticketId}`);
    expect(rowHref(sample.rows[2]!)).toBe(`/analytics/machines/${sample.rows[2]!.machineId}`);
    expect(sample.rows.map(hasPointsLeft)).toEqual([false, true, false]);
  });
});
