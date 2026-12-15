import { describe, expect, it } from 'vitest';
import {
  anatomyShares,
  attention,
  clock,
  daySpans,
  hourLevels,
  peopleGrid,
  workbook,
} from './model.js';
import { workFlowSample } from './sample.js';

const flow = workFlowSample();

describe('Work Flow model', () => {
  it('counts what needs a look now', () => {
    expect(attention(flow)).toEqual({ notStarted: 1, paused: 1, handback: 0, slow: 2 });
  });

  it('splits the downtime into shares that add up to the whole bar', () => {
    const parts = anatomyShares(flow);
    expect(parts.map((p) => p.part)).toEqual(['waitingToStart', 'handsOn', 'waiting', 'handover']);
    expect(parts.reduce((sum, p) => sum + p.pct, 0)).toBeCloseTo(100);
  });

  it('keeps people in name order, a cell per date, and a day with nothing logged untinted', () => {
    const grid = peopleGrid(flow);
    expect(grid.map((r) => r.person.name)).toEqual([
      'Technician A',
      'Technician B',
      'Technician C',
    ]);
    expect(grid[0]!.cells).toHaveLength(30);
    expect(grid[0]!.cells.find((c) => c.date === '2026-11-03')!.level).not.toBeNull();
    expect(grid[0]!.cells.find((c) => c.date === '2026-11-04')!.level).toBeNull();
  });

  it('draws a day without its gaps, and a stretch over four hours apart from the work', () => {
    const day = flow.day!;
    const c = day.people.find((p) => p.name === 'Technician C')!;
    const spans = daySpans(day, c.blocks);
    expect(spans.map((s) => s.kind)).toEqual(['work', 'long']);
    expect(spans[0]!.from).toBeCloseTo((510 / 1440) * 100);
  });

  it('prints a minute of the day as a clock', () => {
    expect(clock(0)).toBe('00:00');
    expect(clock(585)).toBe('09:45');
  });

  it('tints only the hours that had a breakdown', () => {
    const levels = hourLevels(flow).flat();
    expect(levels.filter((l) => l !== null).length).toBeGreaterThan(0);
    expect(levels.filter((l) => l === null).length).toBeGreaterThan(100);
  });

  it('builds the Excel copy with exact minutes', () => {
    const [people, raised] = workbook(flow, {
      peopleSheet: 'P',
      raisedSheet: 'R',
      people: ['Name', 'Minutes', 'Jobs'],
      raised: ['Ticket'],
    });
    expect(people!.rows[1]!.slice(0, 3)).toEqual(['Technician A', 90, 1]);
    expect(raised!.rows).toHaveLength(1 + flow.raised.length);
  });
});
