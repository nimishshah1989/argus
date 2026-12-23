import type { PmAnalysisReply, PmAnalysisRow } from '@uptimo/shared/pm-analysis';

/** Made-up PMs for the guard tests that walk every screen's figures. */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (n: number, over: Partial<PmAnalysisRow>): PmAnalysisRow => ({
  reportId: id(n),
  ticketId: id(100 + n),
  ref: `PM-000${n}`,
  machineId: id(200 + n),
  machineCode: `TC-0${n}`,
  category: 'Turning Center',
  cell: 'Cell A',
  date: '2026-12-10',
  minutes: 180,
  points: { total: 32, ticked: 32 },
  ...over,
});

export const PM_ANALYSIS_SAMPLE: PmAnalysisReply = {
  from: '2026-09-24',
  to: '2026-12-23',
  all: {
    pms: 3,
    timed: 2,
    avgMinutes: 135,
    withPoints: 2,
    tickedPct: 95.3,
    allTicked: 1,
    someUnticked: 1,
    pointsTotal: 64,
    pointsTicked: 61,
  },
  byCategory: [
    {
      category: 'Turning Center',
      pms: 2,
      timed: 1,
      avgMinutes: 180,
      withPoints: 2,
      tickedPct: 95.3,
    },
    { category: 'VMC', pms: 1, timed: 1, avgMinutes: 90, withPoints: 0, tickedPct: null },
  ],
  rows: [
    row(1, {}),
    row(2, { date: '2026-12-04', minutes: null, points: { total: 32, ticked: 29 } }),
    row(3, {
      date: '2026-11-20',
      ticketId: null,
      ref: null,
      category: 'VMC',
      minutes: 90,
      points: null,
    }),
  ],
};
