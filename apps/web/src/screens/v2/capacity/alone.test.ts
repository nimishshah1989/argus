import { describe, expect, it } from 'vitest';
import type { CapacityReply } from '@uptimo/shared/machine-specs';
import { aloneFigure } from './model.js';
import { CAPACITY_SAMPLE } from './sample.js';

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key} ${JSON.stringify(values)}` : key;
const stop = (n: number, backupIds: string[] | null) => ({
  ticketId: `00000000-0000-4000-8000-00000000010${n}`,
  ref: `BD-${n}`,
  machineId: `00000000-0000-4000-8000-00000000000${n}`,
  reportedAt: '2026-12-22T08:00:00.000Z',
  backupIds,
});
const reply = (stopped: CapacityReply['stopped']): CapacityReply => ({
  ...CAPACITY_SAMPLE,
  stopped,
});

describe('"Stopped with no backup" never reads a green 0 it does not know (demo test, 22 Dec)', () => {
  it('reads a dash, not green, when no stop has specs', () => {
    expect(aloneFigure(reply([stop(1, null), stop(2, null)]), 0, t)).toEqual({
      value: '–',
      sub: 'capacity.kpi.alone.unknown {"count":2}',
      status: 'neutral',
    });
  });

  it('counts the known stops and says how many are not known', () => {
    expect(aloneFigure(reply([stop(1, []), stop(2, null)]), 1, t)).toMatchObject({
      value: '1',
      status: 'bad',
    });
    expect(aloneFigure(reply([stop(1, ['x']), stop(2, null)]), 0, t).status).toBe('neutral');
  });

  it('is green only when every stop is known and covered', () => {
    expect(aloneFigure(reply([stop(1, ['x'])]), 0, t)).toEqual({
      value: '0',
      sub: 'capacity.kpi.alone.sub',
      status: 'good',
    });
  });
});
