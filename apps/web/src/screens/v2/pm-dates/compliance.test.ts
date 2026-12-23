import { describe, expect, it } from 'vitest';
import { readPmCompliance } from '../../analytics/pm-calendar-view.js';
import { complianceTiles, PLANNED_WORK_HREF } from './compliance.js';
import { loadMatrix } from './model.js';
import { SAMPLE } from './sample.js';
import { pmStageKey } from '../pm-phase.js';

const t = (key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${Object.values(values).join(' ')}` : key;

describe('the PM page top line (Bhaven PM4, PM5)', () => {
  it('puts PM compliance and schedule compliance first, each opening Planned work', () => {
    const view = readPmCompliance({
      from: '2026-12-01',
      to: '2026-12-22',
      pm: { pct: 87.5, eligible: 8, onTime: 7 },
      schedule: { pct: 90, eligible: 10, done: 9 },
    });
    const tiles = complianceTiles(view, t);
    expect(tiles.map((tile) => [tile.label, tile.value])).toEqual([
      ['pm.compliance.pm', '87.5 %'],
      ['pm.compliance.schedule', '90.0 %'],
    ]);
    expect(tiles.every((tile) => tile.link?.href === PLANNED_WORK_HREF)).toBe(true);
    expect(tiles.every((tile) => tile.status === undefined)).toBe(true);
  });

  it('says nothing is judged yet instead of 0 %, and shows no tile without the figure', () => {
    const empty = readPmCompliance({ from: '2026-12-01', to: '2026-12-22', pm: {}, schedule: {} });
    expect(complianceTiles(empty, t).map((tile) => [tile.value, tile.sub])).toEqual([
      ['—', 'pmdates.compliance.none'],
      ['—', 'pmdates.compliance.none'],
    ]);
    expect(complianceTiles(null, t)).toEqual([]);
  });

  it("names every machine with a PM that day, with where its date stands, in the load chart's hover", () => {
    const m = loadMatrix(SAMPLE.items, '2026-12-14', t, (d) => d);
    const tuesday = m.rows[0]?.cells[1]?.name ?? '';
    const lines = tuesday.split('\n');
    expect(lines).toHaveLength(2);
    const date = SAMPLE.items.find((i) => i.plannedOn === '2026-12-15');
    // its job is under way, and the word says so
    const words = date && pmStageKey(date.stage, date.ticket?.status);
    expect(words).toBe('pmdates.stage.job_started');
    expect(lines[1]).toBe(`pmdates.load.machine ${date?.machineCode} ${words}`);
  });
});
