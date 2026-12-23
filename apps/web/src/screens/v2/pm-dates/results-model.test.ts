import { describe, expect, it } from 'vitest';
import type { PmFiguresReply } from '@uptimo/shared';
import { decidedOf, resultCounts, resultOf, resultsPeriod, resultTiles } from './results-model.js';

const M = '00000000-0000-4000-8000-000000000001';
const t = (key: string, vars?: Record<string, unknown>) =>
  vars ? `${key} ${JSON.stringify(vars)}` : key;

const reply = (over: Partial<PmFiguresReply> = {}): PmFiguresReply => ({
  from: '2025-12-22',
  to: '2026-12-21',
  today: '2026-12-21',
  onTime: {
    onTime: 8,
    early: 1,
    late: 0,
    missed: 1,
    pastTolerance: 0,
    open: 3,
    cancelled: 2,
    pct: 80,
  },
  overdue: [],
  missed: [],
  breakdownsAfter: {
    windowDays: 14,
    done: 9,
    judged: 8,
    followed: 2,
    sharePct: 25,
    breakdowns: 3,
    machines: [],
    rows: [
      {
        occurrenceId: M,
        machineId: M,
        machineCode: 'VMC-1',
        cell: null,
        doneOn: '2026-05-01',
        windowOver: true,
        breakdowns: [],
      },
      {
        occurrenceId: M.replace(/1$/, '2'),
        machineId: M,
        machineCode: 'VMC-1',
        cell: null,
        doneOn: '2026-06-01',
        windowOver: true,
        breakdowns: [{ ticketId: M, ref: 'BD-1', reportedOn: '2026-06-03', days: 2 }],
      },
    ],
  },
  ...over,
});

describe('PM results on the PM dates page', () => {
  it('reads the last twelve months, today included, inside the one-year cap', () => {
    expect(resultsPeriod('2026-12-21')).toEqual({ from: '2025-12-22', to: '2026-12-21' });
  });

  it('judges on time out of the finished dates only', () => {
    expect(decidedOf(reply().onTime)).toBe(10);
  });

  it('lists only the PMs a breakdown followed', () => {
    expect(resultCounts(reply())).toEqual({ overdue: 0, missed: 0, after: 1 });
  });

  it('opens the asked list, else the first with rows, else overdue', () => {
    const counts = { overdue: 0, missed: 2, after: 1 };
    expect(resultOf('after', counts)).toBe('after');
    expect(resultOf('nonsense', counts)).toBe('missed');
    expect(resultOf(null, { overdue: 0, missed: 0, after: 0 })).toBe('overdue');
  });

  it('draws three tiles that each open their list on this page', () => {
    const tiles = resultTiles(reply(), t);
    expect(tiles.map((tile) => tile.id)).toEqual([
      'pm-dates.missed',
      'pm-dates.overdue',
      'pm-dates.after',
    ]);
    expect(tiles.every((tile) => tile.link?.href.startsWith('/analytics/pm-dates?result='))).toBe(
      true,
    );
    expect(tiles[2]!.sub).toContain('"days":14');
  });

  it('counts the missed dates instead of a second on-time rate, and marks overdue past its window as bad', () => {
    const none = reply({
      onTime: {
        onTime: 0,
        early: 0,
        late: 0,
        missed: 0,
        pastTolerance: 0,
        open: 2,
        cancelled: 0,
        pct: null,
      },
      overdue: [
        {
          id: M,
          machineId: M,
          machineCode: 'VMC-1',
          cell: null,
          plannedOn: '2026-12-01',
          daysOverdue: 20,
          toleranceDays: 7,
          state: 'locked',
          stage: 'locked',
          pastTolerance: true,
          inProgress: false,
        },
      ],
    });
    const [missed, overdue] = resultTiles(none, t);
    expect(missed!.value).toBe('0');
    expect(missed!.status).toBe('good');
    expect(overdue!.status).toBe('bad');
  });
});
